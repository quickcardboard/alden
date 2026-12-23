package com.alden.app;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewTreeObserver;
import android.view.WindowManager;
import android.view.animation.OvershootInterpolator;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Locale;

/**
 * Dictation that waits. Google's own speech dialog ends at the first short
 * pause and ignores requests to wait longer, so this listens with the phone's
 * speech engine directly: each time the engine ends a phrase it is started
 * again, until SILENCE_MS without a word or a tap on Done.
 *
 * Answers like RecognizerIntent.ACTION_RECOGNIZE_SPEECH (RESULT_OK with
 * EXTRA_RESULTS), and falls back to that dialog when the microphone is refused
 * or the engine can't be used directly.
 */
public class DictationActivity extends Activity implements RecognitionListener {

    static final long SILENCE_MS = 5000;        // quiet time after the last word
    private static final long NOTHING_MS = 12000; // nobody said anything at all
    private static final long LAST_WORDS_MS = 1500; // how long Done waits for the engine
    private static final long RING_AFTER_MS = 700;   // a pause: Alden tilts their head
    private static final long HINT_AFTER_MS = 1800;  // "Still listening"
    static final String EXTRA_FROM = "from";         // Rect on screen of the pressed button
    private static final int REQ_MIC = 1;
    private static final int REQ_SYSTEM = 2;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final StringBuilder heard = new StringBuilder(); // finished phrases
    private String partial = "";      // the phrase being spoken
    private SpeechRecognizer engine;
    private long lastWordAt;
    private int quickErrors = 0;
    private boolean speaking = false;
    private boolean sawPartial = false;
    private boolean finishing = false;
    private boolean closed = false;
    private boolean usingSystemDialog = false;
    private boolean leaving = false;
    private boolean engineLanguage = false;
    private int lastError = 0;

    private TextView textView;
    private ScrollView scroll;
    private View hint;
    private ListeningBubble bubble;

    static Intent systemIntent(Context ctx) {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, ctx.getPackageName());
        i.putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak your entry...");
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        // Only hints: some engines honour them, Google's usually does not.
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, SILENCE_MS);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, SILENCE_MS);
        return i;
    }

    /** Light or dark as chosen in Alden's settings; "system" leaves the phone's. */
    @Override
    protected void attachBaseContext(Context base) {
        super.attachBaseContext(base);
        String mode = base.getSharedPreferences(AldenWidgetProvider.PREFS_NAME, MODE_PRIVATE)
                .getString(AldenWidgetProvider.KEY_COLOR_MODE, "system");
        if (!"dark".equals(mode) && !"light".equals(mode)) return;
        Configuration only = new Configuration();
        only.fontScale = 0; // 0 = leave the phone's text size alone
        only.uiMode = "dark".equals(mode) ? Configuration.UI_MODE_NIGHT_YES : Configuration.UI_MODE_NIGHT_NO;
        applyOverrideConfiguration(only);
    }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setContentView(R.layout.dictation);
        // From Android 16, Back no longer reaches onBackPressed.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::finishListening);
        }
        textView = findViewById(R.id.dictation_text);
        scroll = findViewById(R.id.dictation_scroll);
        hint = findViewById(R.id.dictation_hint);
        bubble = findViewById(R.id.dictation_bubble);
        SharedPreferences prefs = getSharedPreferences(AldenWidgetProvider.PREFS_NAME, MODE_PRIVATE);
        int buttonColor = Color.parseColor("#4D7C6F");
        try {
            int accent = Color.parseColor(prefs.getString(AldenWidgetProvider.KEY_ACCENT, "#4D7C6F"));
            TextView done = findViewById(R.id.dictation_done);
            done.setBackgroundTintList(ColorStateList.valueOf(accent));
            double light = (0.299 * Color.red(accent) + 0.587 * Color.green(accent) + 0.114 * Color.blue(accent)) / 255;
            if (light > 0.64) done.setTextColor(Color.parseColor("#111827")); // as getContrastFg in the app
            buttonColor = accent;
        } catch (IllegalArgumentException ignored) {
            // keep the colours from the layout
        }
        bubble.setCharacter("puppy".equals(prefs.getString(AldenWidgetProvider.KEY_CHARACTER, "cat")));
        bubble.setColors(
                AldenWidgetProvider.colorOr(prefs.getString(AldenWidgetProvider.KEY_LOGO_BG, ""), "#8FD8BB"),
                AldenWidgetProvider.colorOr(prefs.getString(AldenWidgetProvider.KEY_LOGO_GROUND, ""), "#5FBD99"),
                buttonColor);
        findViewById(R.id.dictation_done).setOnClickListener(v -> finishListening());
        findViewById(R.id.dictation_cancel).setOnClickListener(v -> close(""));
        findViewById(R.id.dictation_root).setOnTouchListener((v, e) -> { // outside the bubble
            if (e.getAction() == MotionEvent.ACTION_UP) finishListening();
            return true;
        });

        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            openSystemDialog("this phone offers no speech service to apps");
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, REQ_MIC);
        } else {
            begin();
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code != REQ_MIC || closed) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) begin();
        else openSystemDialog("the microphone is not allowed for Alden");
    }

    private void begin() {
        lastWordAt = SystemClock.elapsedRealtime();
        popUp();
        listen();
        handler.postDelayed(this::watchSilence, 40);
    }

    /** The bubble grows out of the button that was pressed, then the rest appears. */
    private void popUp() {
        final View content = findViewById(R.id.dictation_content);
        content.getViewTreeObserver().addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener() {
            @Override
            public boolean onPreDraw() {
                content.getViewTreeObserver().removeOnPreDrawListener(this);
                content.setVisibility(View.VISIBLE);
                Rect from = startButton();
                bubble.popFrom(from.exactCenterX(), from.exactCenterY(), from.width());
                float dp = getResources().getDisplayMetrics().density;
                View words = findViewById(R.id.dictation_words);
                words.setPivotX(words.getWidth() / 2f);
                words.setPivotY(words.getHeight());
                words.setScaleX(0.7f);
                words.setScaleY(0.7f);
                words.setTranslationY(30 * dp);
                words.setAlpha(0f);
                words.animate().alpha(1f).scaleX(1f).scaleY(1f).translationY(0f)
                        .setInterpolator(new OvershootInterpolator(1.2f)).setStartDelay(200).setDuration(340).start();
                View buttons = findViewById(R.id.dictation_buttons);
                buttons.setTranslationY(26 * dp);
                buttons.setAlpha(0f);
                buttons.animate().alpha(1f).translationY(0f).setStartDelay(260).setDuration(240).start();
                handler.postDelayed(() -> { if (!finishing && !closed) bubble.setEyes(ListeningBubble.EYES_ROUND); }, 900);
                return true;
            }
        });
    }

    /** Where the pressed button is on screen; bottom centre when unknown. */
    private Rect startButton() {
        Rect from = getIntent().getParcelableExtra(EXTRA_FROM);
        View root = findViewById(R.id.dictation_root);
        float dp = getResources().getDisplayMetrics().density;
        int[] at = new int[2];
        root.getLocationOnScreen(at);
        if (from != null && from.width() > 8 * dp && from.width() < 120 * dp
                && Rect.intersects(from, new Rect(at[0], at[1], at[0] + root.getWidth(), at[1] + root.getHeight()))) {
            return from;
        }
        int half = Math.round(28 * dp), x = at[0] + root.getWidth() / 2, y = at[1] + root.getHeight() - Math.round(52 * dp);
        return new Rect(x - half, y - half, x + half, y + half);
    }

    private void listen() {
        if (closed || finishing) return;
        speaking = false;
        try {
            if (engine == null) {
                engine = SpeechRecognizer.createSpeechRecognizer(this);
                engine.setRecognitionListener(this);
            }
            Intent i = systemIntent(this);
            i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            if (engineLanguage) i.removeExtra(RecognizerIntent.EXTRA_LANGUAGE);
            engine.startListening(i);
        } catch (RuntimeException e) {
            giveUp();
        }
    }

    private void watchSilence() {
        if (closed || finishing) return;
        long quiet = SystemClock.elapsedRealtime() - lastWordAt;
        long limit = spoken().isEmpty() ? NOTHING_MS : SILENCE_MS;
        // An engine without live text only tells us that someone is speaking.
        boolean midPhrase = speaking && !sawPartial;
        if (!midPhrase && quiet > limit) {
            finishListening();
            return;
        }
        // The ring shows how much of the silence is left.
        boolean pause = !midPhrase && quiet > RING_AFTER_MS && !spoken().isEmpty();
        bubble.setQuiet(pause ? (quiet - RING_AFTER_MS) / (float) (limit - RING_AFTER_MS) : -1f);
        hint.setVisibility(pause && quiet > HINT_AFTER_MS ? View.VISIBLE : View.GONE);
        handler.postDelayed(this::watchSilence, 40);
    }

    private String spoken() {
        String now = partial.trim();
        if (heard.length() == 0) return now;
        return now.isEmpty() ? heard.toString() : heard + " " + now;
    }

    private void keep(String phrase) {
        partial = phrase;
        String all = spoken();
        heard.setLength(0);
        heard.append(all);
        partial = "";
        show();
    }

    private void show() {
        String all = spoken();
        textView.setText(all.isEmpty() ? getString(R.string.dictation_listening) : all);
        scroll.post(() -> scroll.fullScroll(View.FOCUS_DOWN));
    }

    /** Done, silence, Back or a tap outside: keep what was said. */
    private void finishListening() {
        if (closed || finishing) return;
        finishing = true;
        if (engine == null || partial.trim().isEmpty() && !speaking) {
            close(spoken());
            return;
        }
        try {
            engine.stopListening(); // the last words arrive in onResults
        } catch (RuntimeException e) {
            close(spoken());
            return;
        }
        handler.postDelayed(() -> close(spoken()), LAST_WORDS_MS);
    }

    /** The engine can't go on: keep what there is, or let Google's dialog try. */
    private void giveUp() {
        if (closed) return;
        if (spoken().isEmpty() && !finishing) openSystemDialog("the speech service stopped (error " + lastError + ")");
        else close(spoken());
    }

    private void close(String text) {
        if (closed) return;
        closed = true;
        stopEngine();
        String clean = text.trim();
        if (clean.isEmpty()) {
            setResult(RESULT_CANCELED);
        } else {
            setResult(RESULT_OK, new Intent().putStringArrayListExtra(
                    RecognizerIntent.EXTRA_RESULTS, new ArrayList<>(Collections.singletonList(clean))));
        }
        View content = findViewById(R.id.dictation_content);
        if (content.getVisibility() != View.VISIBLE || leaving) {
            leave();
            return;
        }
        long smile = clean.isEmpty() ? 0 : 320; // Alden is happy, then back into the button
        if (smile > 0) {
            textView.setText(clean);
            bubble.setEyes(ListeningBubble.EYES_HAPPY);
        }
        hint.setVisibility(View.GONE);
        bubble.setQuiet(-1f);
        handler.postDelayed(() -> {
            for (int id : new int[] { R.id.dictation_words, R.id.dictation_buttons }) {
                findViewById(id).animate().alpha(0f).setStartDelay(0).setDuration(130).start();
            }
            Rect to = startButton();
            bubble.shrinkTo(to.exactCenterX(), to.exactCenterY(), to.width(), this::leave);
        }, smile);
        handler.postDelayed(this::leave, smile + 600); // whatever the animation does
    }

    private void leave() {
        handler.removeCallbacksAndMessages(null);
        if (isFinishing()) return;
        finish();
        overridePendingTransition(0, 0);
    }

    private void stopEngine() {
        handler.removeCallbacksAndMessages(null);
        if (engine == null) return;
        try {
            engine.destroy();
        } catch (RuntimeException ignored) {
            // already gone
        }
        engine = null;
    }

    /** Why Google's own window was used instead of the bubble; Settings > Phone check shows it. */
    static final String KEY_SPEECH_NOTE = "speech_note";

    private void noteSpeech(String why) {
        getSharedPreferences(AldenWidgetProvider.PREFS_NAME, MODE_PRIVATE).edit().putString(KEY_SPEECH_NOTE, why).apply();
    }

    private void openSystemDialog(String why) {
        if (closed || usingSystemDialog) return;
        noteSpeech(why);
        usingSystemDialog = true;
        stopEngine();
        findViewById(R.id.dictation_content).setVisibility(View.INVISIBLE);
        try {
            startActivityForResult(systemIntent(this), REQ_SYSTEM);
        } catch (RuntimeException e) { // no speech app at all
            android.widget.Toast.makeText(this, R.string.dictation_unavailable, android.widget.Toast.LENGTH_LONG).show();
            close("");
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != REQ_SYSTEM) return;
        ArrayList<String> list = result == RESULT_OK && data != null
                ? data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
        close(list != null && !list.isEmpty() && list.get(0) != null ? list.get(0) : "");
    }

    @Override
    public void onBackPressed() {
        finishListening();
    }

    @Override
    protected void onStop() {
        super.onStop();
        // Left the app: never keep the microphone open behind it.
        leaving = true;
        if (closed) leave();
        else if (!usingSystemDialog && engine != null) close(spoken());
    }

    @Override
    protected void onDestroy() {
        stopEngine();
        super.onDestroy();
    }

    // --- RecognitionListener ---
    private static String first(Bundle b) {
        ArrayList<String> list = b != null ? b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) : null;
        return list != null && !list.isEmpty() && list.get(0) != null ? list.get(0).trim() : "";
    }

    @Override
    public void onPartialResults(Bundle b) {
        String now = first(b);
        if (closed || now.isEmpty() || now.equals(partial)) return;
        partial = now;
        sawPartial = true;
        quickErrors = 0;
        lastWordAt = SystemClock.elapsedRealtime();
        show();
    }

    @Override
    public void onResults(Bundle b) {
        if (closed) return;
        String now = first(b);
        speaking = false;
        quickErrors = 0;
        if (!now.isEmpty() && partial.isEmpty()) lastWordAt = SystemClock.elapsedRealtime();
        keep(now.isEmpty() ? partial : now);
        if (finishing) close(spoken());
        else handler.postDelayed(this::listen, 60);
    }

    @Override
    public void onError(int error) {
        if (closed) return;
        lastError = error;
        speaking = false;
        keep(partial); // the engine dropped the phrase; its live text is still right
        if (finishing) {
            close(spoken());
            return;
        }
        boolean justQuiet = error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT;
        boolean retry = justQuiet || error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY || error == SpeechRecognizer.ERROR_CLIENT;
        if (!justQuiet) quickErrors++;
        // The phone's exact language ("en-TW") may be unknown to the engine: let it use its own.
        if (!retry && !engineLanguage) {
            engineLanguage = true;
            retry = true;
        }
        if (!retry || quickErrors > 3) {
            giveUp();
            return;
        }
        if (!justQuiet && engine != null) { // a stuck engine is replaced
            engine.destroy();
            engine = null;
        }
        handler.postDelayed(this::listen, justQuiet ? 60 : 350);
    }

    @Override
    public void onBeginningOfSpeech() {
        noteSpeech("");
        speaking = true;
        lastWordAt = SystemClock.elapsedRealtime();
    }

    @Override
    public void onEndOfSpeech() {
        speaking = false;
    }

    @Override
    public void onRmsChanged(float db) {
        bubble.setVoice(db / 10f);
    }

    @Override public void onReadyForSpeech(Bundle params) { }
    @Override public void onBufferReceived(byte[] buffer) { }
    @Override public void onEvent(int type, Bundle params) { }
}

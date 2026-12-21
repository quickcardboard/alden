package com.alden.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognizerIntent;
import android.view.View;
import android.view.ViewParent;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

import java.io.File;
import java.util.ArrayList;
import java.util.Locale;

public class QuickCaptureActivity extends BridgeActivity {

    private ActivityResultLauncher<Intent> speechLauncher;
    private ActivityResultLauncher<Intent> photoLauncher;
    private String pendingVoiceMode = "auto";
    private String pendingPhotoMode = "log";
    private String pendingPhotoPath = null;
    private boolean launchedSpeechDirectly = false;
    private boolean launchedPhotoDirectly = false;
    private int lastInsetTopPx = 0;
    private int lastInsetBottomPx = 0;
    private int lastImeBottomPx = 0;

    @Override
    public void setTheme(int resid) {
        // Capacitor's BridgeActivity.onCreate() forces AppTheme_NoActionBar,
        // which clobbers our translucent window theme into an opaque gray screen.
        super.setTheme(R.style.AppTheme_TransparentOverlay);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Extract intent BEFORE super.onCreate so WebView boots cleanly into transparent overlay mode
        Intent launchIntent = getIntent();
        String initialAction = launchIntent != null ? launchIntent.getStringExtra("alden_action") : null;
        String initialMode = launchIntent != null ? launchIntent.getStringExtra("alden_mode") : null;
        String initialEntryId = launchIntent != null ? launchIntent.getStringExtra("alden_entry_id") : null;
        if (initialAction == null || initialAction.isEmpty()) initialAction = "capture";
        if (initialMode == null || initialMode.isEmpty()) initialMode = "auto";
        if (initialEntryId == null) initialEntryId = "";

        if ("voice".equals(initialAction)) {
            AldenWidgetPlugin.setPendingLaunch("voice_wait", initialMode, "", "", true);
        } else if ("camera".equals(initialAction)) {
            AldenWidgetPlugin.setPendingLaunch("photo_wait", initialMode, "", "", true);
        } else {
            AldenWidgetPlugin.setPendingLaunch(initialAction, initialMode, initialEntryId, "", true);
        }

        if (launchIntent != null) {
            launchIntent.removeExtra("alden_action");
            launchIntent.removeExtra("alden_mode");
            launchIntent.removeExtra("alden_entry_id");
        }

        registerPlugin(AldenWidgetPlugin.class);
        registerPlugin(AldenCalendarPlugin.class);
        registerPlugin(AldenStoragePlugin.class);
        super.onCreate(savedInstanceState);

        speechLauncher = registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(),
                result -> {
                    launchedSpeechDirectly = false;
                    Intent data = result.getData();
                    if (result.getResultCode() == Activity.RESULT_OK && data != null) {
                        ArrayList<String> matches = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
                        if (matches != null && !matches.isEmpty() && matches.get(0) != null && !matches.get(0).trim().isEmpty()) {
                            String transcript = matches.get(0).trim();
                            dispatchOverlayPayloadWithRetry("voice_result", pendingVoiceMode, "", transcript);
                            return;
                        }
                    }
                    finish();
                    overridePendingTransition(0, 0);
                });

        photoLauncher = registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(),
                result -> {
                    launchedPhotoDirectly = false;
                    if (result.getResultCode() == Activity.RESULT_OK) {
                        String dataUrl = AldenWidgetPlugin.decodePhotoResultToDataUrl(this, result.getData(), pendingPhotoPath);
                        cleanupPendingPhoto();
                        if (dataUrl != null && !dataUrl.isEmpty()) {
                            dispatchOverlayPayloadWithRetry("photo_result", pendingPhotoMode, "", dataUrl);
                            return;
                        }
                    }
                    cleanupPendingPhoto();
                    finish();
                    overridePendingTransition(0, 0);
                });

        applyTranslucentBlurWindow();
        installSafeAreaInsetBridge();

        final String actToRun = initialAction;
        final String modeToRun = initialMode;
        if ("voice".equals(actToRun)) {
            getWindow().getDecorView().post(() -> launchDirectSpeech(modeToRun));
        } else if ("camera".equals(actToRun)) {
            getWindow().getDecorView().post(() -> launchDirectPhotoChooser(modeToRun));
        }

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    WebView wv = getBridge().getWebView();
                    wv.post(() -> wv.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('alden-overlay-back'));",
                            null));
                } else {
                    finish();
                    overridePendingTransition(0, 0);
                }
            }
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        applyTranslucentBlurWindow();
        injectSafeAreaInsets();
    }

    private void installSafeAreaInsetBridge() {
        ViewCompat.setOnApplyWindowInsetsListener(getWindow().getDecorView(), (v, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            lastInsetTopPx = bars.top;
            lastInsetBottomPx = bars.bottom;
            lastImeBottomPx = ime.bottom;
            injectSafeAreaInsets();
            return insets;
        });
        getWindow().getDecorView().postDelayed(this::injectSafeAreaInsets, 350);
    }

    private void injectSafeAreaInsets() {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        WebView wv = getBridge().getWebView();
        float density = getResources().getDisplayMetrics().density;
        if (density <= 0f) density = 1f;
        int topDp = Math.round(lastInsetTopPx / density);
        int botDp = Math.round(lastInsetBottomPx / density);
        int decorH = getWindow().getDecorView().getHeight();
        int kbPx = 0;
        if (lastImeBottomPx > 0 && decorH > 0 && wv.getHeight() >= decorH - lastInsetBottomPx - 30) {
            kbPx = lastImeBottomPx;
        }
        int kbDp = Math.round(kbPx / density);
        final String js = "document.documentElement.style.setProperty('--alden-safe-top','" + topDp
                + "px');document.documentElement.style.setProperty('--alden-safe-bottom','" + botDp
                + "px');document.documentElement.style.setProperty('--alden-kb-bottom','" + kbDp + "px');"
                + "window.dispatchEvent(new Event('alden-insets'));";
        wv.post(() -> wv.evaluateJavascript(js, null));
    }

    private void applyTranslucentBlurWindow() {
        try {
            Window win = getWindow();
            if (win != null) {
                win.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
                View decor = win.getDecorView();
                if (decor != null) decor.setBackgroundColor(Color.TRANSPARENT);

                WindowManager.LayoutParams lp = win.getAttributes();
                win.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
                lp.dimAmount = 0.28f;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    win.addFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND);
                    lp.setBlurBehindRadius(36);
                    win.setAttributes(lp);
                    win.setBackgroundBlurRadius(36);
                } else {
                    win.setAttributes(lp);
                }
            }
        } catch (Exception ignored) {
        }

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView wv = getBridge().getWebView();
            wv.setBackgroundColor(Color.TRANSPARENT);
            wv.setLayerType(View.LAYER_TYPE_HARDWARE, null);
            ViewParent p = wv.getParent();
            while (p instanceof View) {
                ((View) p).setBackgroundColor(Color.TRANSPARENT);
                p = p.getParent();
            }
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureOverlayIntent(intent, true);
    }

    private void launchDirectSpeech(String mode) {
        if (launchedSpeechDirectly || speechLauncher == null) return;
        pendingVoiceMode = (mode != null && !mode.isEmpty()) ? mode : "auto";
        Intent speechIntent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        speechIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        speechIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault());
        speechIntent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        speechIntent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak your entry...");
        speechIntent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        try {
            launchedSpeechDirectly = true;
            speechLauncher.launch(speechIntent);
        } catch (Exception e) {
            launchedSpeechDirectly = false;
            dispatchOverlayPayloadWithRetry("voice", pendingVoiceMode, "", "");
        }
    }

    private void launchDirectPhotoChooser(String mode) {
        if (launchedPhotoDirectly || photoLauncher == null) return;
        pendingPhotoMode = (mode != null && !mode.isEmpty() && !"auto".equals(mode)) ? mode : "log";
        try {
            File photoFile = new File(getCacheDir(), "alden_cap_" + System.currentTimeMillis() + ".jpg");
            pendingPhotoPath = photoFile.getAbsolutePath();
            Intent chooser = AldenWidgetPlugin.buildPhotoChooserIntent(this, photoFile);
            launchedPhotoDirectly = true;
            photoLauncher.launch(chooser);
        } catch (Exception e) {
            launchedPhotoDirectly = false;
            cleanupPendingPhoto();
            dispatchOverlayPayloadWithRetry("camera", pendingPhotoMode, "", "");
        }
    }

    private void cleanupPendingPhoto() {
        if (pendingPhotoPath != null) {
            try {
                File f = new File(pendingPhotoPath);
                if (f.exists()) f.delete();
            } catch (Exception ignored) {
            }
            pendingPhotoPath = null;
        }
    }

    private void dispatchOverlayPayloadWithRetry(String action, String mode, String entryId, String transcript) {
        dispatchOverlayPayload(action, mode, entryId, transcript, true);
        if (getBridge() != null && getBridge().getWebView() != null) {
            try {
                JSONObject detail = new JSONObject();
                detail.put("action", action);
                detail.put("mode", mode);
                detail.put("entryId", entryId);
                detail.put("transcript", transcript);
                detail.put("overlayOnly", true);
                final String js = "window.dispatchEvent(new CustomEvent('alden-widget-launch', { detail: "
                        + detail.toString() + " }));";
                WebView wv = getBridge().getWebView();
                wv.postDelayed(() -> wv.evaluateJavascript(js, null), 300);
            } catch (Exception ignored) {
            }
        }
    }

    private void dispatchOverlayPayload(String action, String mode, String entryId, String transcript, boolean dispatchNow) {
        AldenWidgetPlugin.setPendingLaunch(action, mode, entryId, transcript, true);
        if (dispatchNow && getBridge() != null && getBridge().getWebView() != null) {
            try {
                JSONObject detail = new JSONObject();
                detail.put("action", action);
                detail.put("mode", mode);
                detail.put("entryId", entryId);
                detail.put("transcript", transcript);
                detail.put("overlayOnly", true);
                final String js = "window.dispatchEvent(new CustomEvent('alden-widget-launch', { detail: "
                        + detail.toString() + " }));";
                getBridge().getWebView().post(() ->
                        getBridge().getWebView().evaluateJavascript(js, null));
            } catch (Exception ignored) {
            }
        }
    }

    private void captureOverlayIntent(Intent intent, boolean dispatchNow) {
        if (intent == null) return;
        String action = intent.getStringExtra("alden_action");
        // Capacitor's BridgeActivity.load() calls onNewIntent(getIntent()) during
        // onCreate, after onCreate above has taken the extras. No action therefore
        // means "already handled": defaulting to "capture" here replaced every
        // widget edit with a blank composer.
        if (action == null || action.isEmpty()) return;
        String mode = intent.getStringExtra("alden_mode");
        String entryId = intent.getStringExtra("alden_entry_id");
        if (mode == null || mode.isEmpty()) mode = "auto";
        if (entryId == null) entryId = "";
        final String modeFinal = mode;

        intent.removeExtra("alden_action");
        intent.removeExtra("alden_mode");
        intent.removeExtra("alden_entry_id");

        if ("voice".equals(action)) {
            getWindow().getDecorView().post(() -> launchDirectSpeech(modeFinal));
            return;
        }
        if ("camera".equals(action)) {
            getWindow().getDecorView().post(() -> launchDirectPhotoChooser(modeFinal));
            return;
        }

        dispatchOverlayPayload(action, modeFinal, entryId, "", dispatchNow);
    }
}

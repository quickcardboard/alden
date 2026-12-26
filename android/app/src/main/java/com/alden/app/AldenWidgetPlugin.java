package com.alden.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.ImageDecoder;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.provider.MediaStore;
import android.speech.RecognizerIntent;
import android.util.Base64;
import android.view.inputmethod.InputMethodManager;
import android.webkit.WebView;

import androidx.activity.result.ActivityResult;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.lang.ref.WeakReference;
import java.util.ArrayList;

@CapacitorPlugin(name = "AldenWidget", permissions = {
        @Permission(alias = "notifications", strings = { "android.permission.POST_NOTIFICATIONS" })
})
public class AldenWidgetPlugin extends Plugin {

    private static volatile String pendingAction = "";
    private static volatile String pendingMode = "auto";
    private static volatile String pendingEntryId = "";
    private static volatile String pendingTranscript = "";
    private static volatile boolean pendingOverlayOnly = false;

    private String pendingPhotoPath = null;

    public static void setPendingLaunch(String action, String mode, String entryId, boolean overlayOnly) {
        setPendingLaunch(action, mode, entryId, "", overlayOnly);
    }

    public static void setPendingLaunch(String action, String mode, String entryId, String transcript, boolean overlayOnly) {
        pendingAction = action != null ? action : "";
        pendingMode = (mode != null && !mode.isEmpty()) ? mode : "auto";
        pendingEntryId = entryId != null ? entryId : "";
        pendingTranscript = transcript != null ? transcript : "";
        pendingOverlayOnly = overlayOnly;
    }

    @PluginMethod
    public void syncWidgetData(PluginCall call) {
        String entriesJson = call.getString("entries", "[]");
        int futureCount = call.getInt("futureCount", 0);
        String accent = call.getString("accent", "#4D7C6F");
        String fontScale = call.getString("fontScale", "md");
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(
                AldenWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
                .putString(AldenWidgetProvider.KEY_ENTRIES, entriesJson)
                .putInt(AldenWidgetProvider.KEY_FUTURE_COUNT, Math.max(0, futureCount))
                .putString(AldenWidgetProvider.KEY_ACCENT, accent)
                .putString(AldenWidgetProvider.KEY_FONT_SCALE, fontScale)
                .putBoolean(AldenWidgetProvider.KEY_AUTO_LOG, call.getBoolean("autoLog", true))
                .putString(AldenWidgetProvider.KEY_LOG_COLOR, call.getString("logColor", accent))
                .putBoolean(AldenWidgetProvider.KEY_H24, call.getBoolean("h24", false))
                .putString(AldenWidgetProvider.KEY_COLOR_MODE, call.getString("colorMode", "system"))
                .putString(AldenWidgetProvider.KEY_CHARACTER, call.getString("character", "cat"))
                .putString(AldenWidgetProvider.KEY_LOGO_BG, call.getString("logoBg", ""))
                .putString(AldenWidgetProvider.KEY_LOGO_GROUND, call.getString("logoGround", ""))
                .apply();
        AldenWidgetProvider.refreshAllWidgets(ctx);
        call.resolve();
    }

    @PluginMethod
    public void consumePendingToggles(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(
                AldenWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(AldenWidgetProvider.KEY_PENDING_TOGGLES, "[]");
        prefs.edit().remove(AldenWidgetProvider.KEY_PENDING_TOGGLES).apply();
        JSObject ret = new JSObject();
        ret.put("ids", raw != null ? raw : "[]");
        call.resolve(ret);
    }

    @PluginMethod
    public void consumePendingLaunch(PluginCall call) {
        JSObject ret = new JSObject();
        // A launch meant for the widget overlay must not turn the main app into it.
        if (pendingOverlayOnly && !(getActivity() instanceof QuickCaptureActivity)) {
            ret.put("action", "");
            ret.put("overlayOnly", false);
            call.resolve(ret);
            return;
        }
        ret.put("action", pendingAction);
        ret.put("mode", pendingMode);
        ret.put("entryId", pendingEntryId);
        ret.put("transcript", pendingTranscript);
        ret.put("overlayOnly", pendingOverlayOnly);
        pendingAction = "";
        pendingMode = "auto";
        pendingEntryId = "";
        pendingTranscript = "";
        pendingOverlayOnly = false;
        call.resolve(ret);
    }

    @PluginMethod
    public void showKeyboard(PluginCall call) {
        Activity act = getActivity();
        if (act != null && getBridge() != null && getBridge().getWebView() != null) {
            act.runOnUiThread(() -> {
                WebView wv = getBridge().getWebView();
                wv.requestFocus();
                wv.post(() -> {
                    InputMethodManager imm = (InputMethodManager) act.getSystemService(Context.INPUT_METHOD_SERVICE);
                    if (imm != null) {
                        imm.showSoftInput(wv, InputMethodManager.SHOW_IMPLICIT);
                    }
                });
            });
        }
        call.resolve();
    }

    @PluginMethod
    public void finishOverlay(PluginCall call) {
        Activity act = getActivity();
        if (act != null) {
            act.runOnUiThread(() -> {
                act.finish();
                act.overridePendingTransition(0, 0);
            });
        }
        call.resolve();
    }

    @PluginMethod
    public void minimizeApp(PluginCall call) {
        Activity act = getActivity();
        if (act != null) {
            act.runOnUiThread(() -> act.moveTaskToBack(true));
        }
        call.resolve();
    }

    @PluginMethod
    public void authenticateBiometric(PluginCall call) {
        Activity act = getActivity();
        if (act == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
            JSObject ret = new JSObject();
            ret.put("authenticated", false);
            ret.put("error", "unavailable");
            call.resolve(ret);
            return;
        }
        String title = call.getString("title", "Unlock Alden");
        String subtitle = call.getString("subtitle", "Verify your identity to continue");
        act.runOnUiThread(() -> {
            try {
                BiometricPrompt.Builder builder = new BiometricPrompt.Builder(act)
                        .setTitle(title)
                        .setSubtitle(subtitle);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    builder.setAllowedAuthenticators(
                            BiometricManager.Authenticators.BIOMETRIC_STRONG
                                    | BiometricManager.Authenticators.DEVICE_CREDENTIAL);
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    builder.setDeviceCredentialAllowed(true);
                } else {
                    builder.setNegativeButton("Cancel", act.getMainExecutor(), (d, w) -> {
                        JSObject ret = new JSObject();
                        ret.put("authenticated", false);
                        ret.put("cancelled", true);
                        call.resolve(ret);
                    });
                }
                BiometricPrompt prompt = builder.build();
                prompt.authenticate(
                        new CancellationSignal(),
                        act.getMainExecutor(),
                        new BiometricPrompt.AuthenticationCallback() {
                            @Override
                            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                                JSObject ret = new JSObject();
                                ret.put("authenticated", true);
                                call.resolve(ret);
                            }

                            @Override
                            public void onAuthenticationError(int errorCode, CharSequence errString) {
                                JSObject ret = new JSObject();
                                ret.put("authenticated", false);
                                ret.put("error", errString != null ? errString.toString() : "error");
                                call.resolve(ret);
                            }

                            @Override
                            public void onAuthenticationFailed() {
                                // Prompt stays visible for retry
                            }
                        });
            } catch (Exception e) {
                JSObject ret = new JSObject();
                ret.put("authenticated", false);
                ret.put("error", e.getMessage());
                call.resolve(ret);
            }
        });
    }

    @PluginMethod
    public void scheduleNotifications(PluginCall call) {
        try {
            Reminders.store(getContext(), new JSONArray(call.getString("items", "[]")), new JSONArray(call.getString("live", "[]")));
        } catch (Exception e) {
            call.reject("Reminders were not scheduled: " + e.getMessage());
            return;
        }
        JSObject ret = new JSObject();
        ret.put("permission", notificationPermission());
        ret.put("exact", Reminders.exact(getContext()));
        call.resolve(ret);
    }

    /** Android's "Alarms & reminders" page for Alden (Android 12+). */
    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            call.resolve();
            return;
        }
        try {
            getActivity().startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                    Uri.fromParts("package", getContext().getPackageName(), null)));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No settings page for this");
        }
    }

    /** Asks the home screen to place the widget. {asked: false} if it can't be asked. */
    @PluginMethod
    public void addWidget(PluginCall call) {
        JSObject ret = new JSObject();
        boolean asked = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            android.appwidget.AppWidgetManager m = android.appwidget.AppWidgetManager.getInstance(getContext());
            asked = m.isRequestPinAppWidgetSupported() && m.requestPinAppWidget(
                    new android.content.ComponentName(getContext(), AldenWidgetProvider.class), null, null);
        }
        ret.put("asked", asked);
        call.resolve(ret);
    }

    @PluginMethod
    public void phoneStatus(PluginCall call) {
        try {
            Context ctx = getContext();
            JSObject ret = JSObject.fromJSONObject(Reminders.status(ctx));
            ret.put("version", ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0).versionName);
            ret.put("phone", Build.MANUFACTURER + " " + Build.MODEL + ", Android " + Build.VERSION.RELEASE);
            ret.put("notifications", notificationPermission());
            ret.put("microphone", ctx.checkCallingOrSelfPermission(android.Manifest.permission.RECORD_AUDIO)
                    == android.content.pm.PackageManager.PERMISSION_GRANTED);
            ret.put("speechService", android.speech.SpeechRecognizer.isRecognitionAvailable(ctx));
            ret.put("speechNote", ctx.getSharedPreferences(AldenWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE)
                    .getString(DictationActivity.KEY_SPEECH_NOTE, ""));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    /** Opens the email app with a draft; sending it is up to the person. */
    @PluginMethod
    public void writeEmail(PluginCall call) {
        android.net.Uri to = android.net.Uri.parse("mailto:" + android.net.Uri.encode(call.getString("to", ""), "@")
                + "?subject=" + android.net.Uri.encode(call.getString("subject", "")) + "&body=" + android.net.Uri.encode(call.getString("body", "")));
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_SENDTO, to));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No email app");
        }
    }

    @PluginMethod
    public void testReminder(PluginCall call) {
        try {
            Reminders.test(getContext());
            call.resolve();
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    /** "granted", "prompt" (Android will still ask), or "denied" (only the phone's settings can allow it). */
    private String notificationPermission() {
        if (NotificationManagerCompat.from(getContext()).areNotificationsEnabled()) {
            return Reminders.channelOff(getContext()) ? "denied" : "granted";
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return "denied";
        PermissionState s = getPermissionState("notifications");
        return s == PermissionState.PROMPT || s == PermissionState.PROMPT_WITH_RATIONALE ? "prompt" : "denied";
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if ("prompt".equals(notificationPermission())) {
            requestPermissionForAlias("notifications", call, "notificationPermissionCallback");
        } else {
            notificationPermissionCallback(call);
        }
    }

    @PermissionCallback
    private void notificationPermissionCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("permission", notificationPermission());
        call.resolve(ret);
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        try {
            getActivity().startActivity(Reminders.settingsPage(getContext()));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No notification settings page");
        }
    }

    private static WeakReference<AldenWidgetPlugin> appPage = new WeakReference<>(null);

    @Override
    public void load() {
        if (getActivity() instanceof MainActivity) appPage = new WeakReference<>(this);
    }

    /** Tells an open app that Done was pressed on a reminder. A closed one finds out when it opens. */
    static void reminderDone() {
        AldenWidgetPlugin p = appPage.get();
        if (p == null || p.getBridge() == null) return;
        WebView wv = p.getBridge().getWebView();
        if (wv != null) wv.post(() -> wv.evaluateJavascript("window.dispatchEvent(new Event('alden-reminder-done'));", null));
    }

    @PluginMethod
    public void startNativeDictation(PluginCall call) {
        Intent intent = new Intent(getContext(), DictationActivity.class);
        Double x = call.getDouble("x"), y = call.getDouble("y"), size = call.getDouble("size");
        if (x != null && y != null && size != null) { // centre and width, in CSS pixels of the page
            int[] at = new int[2];
            getBridge().getWebView().getLocationOnScreen(at);
            float dp = getContext().getResources().getDisplayMetrics().density;
            intent.putExtra(DictationActivity.EXTRA_FROM, new android.graphics.Rect(
                    at[0] + (int) ((x - size / 2) * dp), at[1] + (int) ((y - size / 2) * dp),
                    at[0] + (int) ((x + size / 2) * dp), at[1] + (int) ((y + size / 2) * dp)));
        }
        try {
            startActivityForResult(call, intent, "handleDictationResult");
        } catch (Exception e) {
            JSObject ret = new JSObject();
            ret.put("text", "");
            ret.put("error", "unavailable");
            call.resolve(ret);
        }
    }

    @ActivityCallback
    private void handleDictationResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject ret = new JSObject();
        Intent data = result.getData();
        if (result.getResultCode() == Activity.RESULT_OK && data != null) {
            ArrayList<String> matches = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (matches != null && !matches.isEmpty() && matches.get(0) != null) {
                ret.put("text", matches.get(0));
                call.resolve(ret);
                return;
            }
        }
        ret.put("text", "");
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    // Opens Android's share sheet with one PNG (base64), kept in the app's cache.
    @PluginMethod
    public void shareImage(PluginCall call) {
        try {
            byte[] png = Base64.decode(call.getString("data", ""), Base64.DEFAULT);
            if (png.length == 0) { call.reject("empty"); return; }
            Context ctx = getContext();
            File dir = new File(ctx.getCacheDir(), "shared");
            if (!dir.isDirectory() && !dir.mkdirs()) { call.reject("no cache"); return; }
            File file = new File(dir, "alden-card.png");
            try (FileOutputStream out = new FileOutputStream(file)) { out.write(png); }
            Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", file);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("image/png");
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.setClipData(ClipData.newRawUri("", uri));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(send, null));
            call.resolve();
        } catch (Exception e) {
            call.reject("share failed", e);
        }
    }

    public static Intent buildPhotoChooserIntent(Context ctx, File outFile) {
        Intent pickIntent = new Intent(Intent.ACTION_GET_CONTENT);
        pickIntent.setType("image/*");
        pickIntent.addCategory(Intent.CATEGORY_OPENABLE);

        Intent chooser = Intent.createChooser(pickIntent, "Attach photo");
        try {
            if (outFile != null) {
                Uri photoUri = FileProvider.getUriForFile(
                        ctx, ctx.getPackageName() + ".fileprovider", outFile);
                Intent camIntent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                camIntent.putExtra(MediaStore.EXTRA_OUTPUT, photoUri);
                camIntent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                if (camIntent.resolveActivity(ctx.getPackageManager()) != null) {
                    chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] { camIntent });
                }
            }
        } catch (Exception ignored) {
        }
        return chooser;
    }

    public static String decodePhotoResultToDataUrl(Context ctx, Intent data, String pendingPath) {
        Bitmap bmp = null;
        try {
            if (pendingPath != null) {
                File f = new File(pendingPath);
                if (f.exists() && f.length() > 0) {
                    bmp = BitmapFactory.decodeFile(f.getAbsolutePath());
                }
            }
            if (bmp == null && data != null && data.getData() != null) {
                try (InputStream is = ctx.getContentResolver().openInputStream(data.getData())) {
                    if (is != null) bmp = BitmapFactory.decodeStream(is);
                }
            }
            if (bmp == null && data != null && data.getExtras() != null) {
                Bundle extras = data.getExtras();
                Object raw = extras.get("data");
                if (raw instanceof Bitmap) bmp = (Bitmap) raw;
            }
            if (bmp != null) {
                int w = bmp.getWidth();
                int h = bmp.getHeight();
                int maxDim = 1080;
                if (w > maxDim || h > maxDim) {
                    float scale = (float) maxDim / Math.max(w, h);
                    bmp = Bitmap.createScaledBitmap(
                            bmp,
                            Math.max(1, Math.round(w * scale)),
                            Math.max(1, Math.round(h * scale)),
                            true);
                }
                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                bmp.compress(Bitmap.CompressFormat.JPEG, 82, baos);
                String b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
                return "data:image/jpeg;base64," + b64;
            }
        } catch (Exception ignored) {
        }
        return "";
    }

    /** A picture from another app, at most 1080 px and the right way up; "" when it can't be read. */
    static String decodeSharedPicture(Context ctx, Uri uri) {
        final int max = 1080;
        try {
            Bitmap bmp;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                bmp = ImageDecoder.decodeBitmap(ImageDecoder.createSource(ctx.getContentResolver(), uri), (d, info, src) -> {
                    int w = info.getSize().getWidth(), h = info.getSize().getHeight();
                    float k = Math.min(1f, (float) max / Math.max(w, h));
                    d.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                    d.setTargetSize(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
                });
            } else {
                BitmapFactory.Options o = new BitmapFactory.Options();
                o.inJustDecodeBounds = true;
                try (InputStream is = ctx.getContentResolver().openInputStream(uri)) { BitmapFactory.decodeStream(is, null, o); }
                o.inSampleSize = 1;
                while (Math.max(o.outWidth, o.outHeight) / o.inSampleSize > max * 1.5) o.inSampleSize *= 2;
                o.inJustDecodeBounds = false;
                try (InputStream is = ctx.getContentResolver().openInputStream(uri)) { bmp = BitmapFactory.decodeStream(is, null, o); }
            }
            if (bmp == null) return "";
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.JPEG, 82, out);
            return "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        } catch (Exception | OutOfMemoryError e) {
            return "";
        }
    }

    @PluginMethod
    public void capturePhoto(PluginCall call) {
        Context ctx = getContext();
        File photoFile = new File(ctx.getCacheDir(), "alden_cap_" + System.currentTimeMillis() + ".jpg");
        pendingPhotoPath = photoFile.getAbsolutePath();
        Intent chooser = buildPhotoChooserIntent(ctx, photoFile);
        try {
            startActivityForResult(call, chooser, "handleCameraResult");
        } catch (ActivityNotFoundException e) {
            cleanupPendingPhoto();
            JSObject ret = new JSObject();
            ret.put("dataUrl", "");
            ret.put("error", "unavailable");
            call.resolve(ret);
        }
    }

    @ActivityCallback
    private void handleCameraResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            cleanupPendingPhoto();
            return;
        }
        JSObject ret = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK) {
            cleanupPendingPhoto();
            ret.put("dataUrl", "");
            ret.put("cancelled", true);
            call.resolve(ret);
            return;
        }

        try {
            String dataUrl = decodePhotoResultToDataUrl(getContext(), result.getData(), pendingPhotoPath);
            if (!dataUrl.isEmpty()) {
                ret.put("dataUrl", dataUrl);
            } else {
                ret.put("dataUrl", "");
                ret.put("cancelled", true);
            }
        } catch (Exception e) {
            ret.put("dataUrl", "");
            ret.put("error", e.getMessage());
        } finally {
            cleanupPendingPhoto();
        }
        call.resolve(ret);
    }

    private void cleanupPendingPhoto() {
        if (pendingPhotoPath != null) {
            try {
                File f = new File(pendingPhotoPath);
                if (f.exists()) f.delete();
            } catch (Exception ignored) {}
            pendingPhotoPath = null;
        }
    }
}

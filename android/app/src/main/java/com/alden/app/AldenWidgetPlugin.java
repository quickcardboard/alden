package com.alden.app;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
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
import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.ArrayList;

@CapacitorPlugin(name = "AldenWidget")
public class AldenWidgetPlugin extends Plugin {

    private static volatile String pendingAction = "";
    private static volatile String pendingMode = "auto";
    private static volatile String pendingEntryId = "";
    private static volatile String pendingTranscript = "";
    private static volatile boolean pendingOverlayOnly = false;

    private static final String NOTIF_PREFS = "alden_notif_prefs";
    private static final String KEY_SCHEDULED_CODES = "scheduled_codes";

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
        Context ctx = getContext();
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) {
            call.resolve();
            return;
        }
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        SharedPreferences prefs = ctx.getSharedPreferences(NOTIF_PREFS, Context.MODE_PRIVATE);
        try {
            // Cancel previously scheduled alarms
            JSONArray oldCodes = new JSONArray(prefs.getString(KEY_SCHEDULED_CODES, "[]"));
            for (int i = 0; i < oldCodes.length(); i++) {
                int code = oldCodes.optInt(i, -1);
                if (code < 0) continue;
                Intent cancelIntent = new Intent(ctx, AldenNotificationReceiver.class);
                PendingIntent cancelPi = PendingIntent.getBroadcast(ctx, code, cancelIntent, piFlags);
                am.cancel(cancelPi);
            }

            String raw = call.getString("items", "[]");
            JSONArray items = new JSONArray(raw);
            JSONArray newCodes = new JSONArray();
            long nowMs = System.currentTimeMillis();
            int scheduled = 0;

            for (int i = 0; i < items.length() && scheduled < 50; i++) {
                JSONObject obj = items.optJSONObject(i);
                if (obj == null) continue;
                long triggerMs = obj.optLong("triggerMs", 0L);
                if (triggerMs <= nowMs + 5000L) continue;
                String idStr = obj.optString("id", String.valueOf(i));
                int code = Math.abs(idStr.hashCode() % 1000000) + 2000;
                Intent ni = new Intent(ctx, AldenNotificationReceiver.class);
                ni.putExtra(AldenNotificationReceiver.EXTRA_ID, code);
                ni.putExtra(AldenNotificationReceiver.EXTRA_TITLE, obj.optString("title", "Alden Reminder"));
                ni.putExtra(AldenNotificationReceiver.EXTRA_BODY, obj.optString("body", ""));
                PendingIntent pi = PendingIntent.getBroadcast(ctx, code, ni, piFlags);
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerMs, pi);
                    } else {
                        am.set(AlarmManager.RTC_WAKEUP, triggerMs, pi);
                    }
                    newCodes.put(code);
                    scheduled++;
                } catch (SecurityException ignored) {
                }
            }
            prefs.edit().putString(KEY_SCHEDULED_CODES, newCodes.toString()).apply();
            JSObject ret = new JSObject();
            ret.put("scheduled", scheduled);
            call.resolve(ret);
        } catch (Exception e) {
            call.resolve();
        }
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

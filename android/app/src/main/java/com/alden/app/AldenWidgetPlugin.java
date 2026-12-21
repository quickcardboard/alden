package com.alden.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Bundle;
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

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.util.ArrayList;

@CapacitorPlugin(name = "AldenWidget")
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
    public void startNativeDictation(PluginCall call) {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, java.util.Locale.getDefault());
        intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
        intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak your entry...");
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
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

    @PluginMethod
    public void capturePhoto(PluginCall call) {
        Context ctx = getContext();
        try {
            File photoFile = new File(ctx.getCacheDir(), "alden_cap_" + System.currentTimeMillis() + ".jpg");
            pendingPhotoPath = photoFile.getAbsolutePath();
            Uri photoUri = FileProvider.getUriForFile(
                    ctx, ctx.getPackageName() + ".fileprovider", photoFile);

            Intent camIntent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            camIntent.putExtra(MediaStore.EXTRA_OUTPUT, photoUri);
            camIntent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);

            if (camIntent.resolveActivity(ctx.getPackageManager()) != null) {
                startActivityForResult(call, camIntent, "handleCameraResult");
                return;
            }
            cleanupPendingPhoto();
        } catch (Exception ignored) {
            cleanupPendingPhoto();
        }

        // Fallback to image picker if no camera app is resolved
        Intent pickIntent = new Intent(Intent.ACTION_GET_CONTENT);
        pickIntent.setType("image/*");
        try {
            startActivityForResult(call, pickIntent, "handleCameraResult");
        } catch (ActivityNotFoundException e) {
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

        Bitmap bmp = null;
        try {
            if (pendingPhotoPath != null) {
                File f = new File(pendingPhotoPath);
                if (f.exists() && f.length() > 0) {
                    bmp = BitmapFactory.decodeFile(f.getAbsolutePath());
                }
            }
            Intent data = result.getData();
            if (bmp == null && data != null && data.getData() != null) {
                try (InputStream is = getContext().getContentResolver().openInputStream(data.getData())) {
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
                ret.put("dataUrl", "data:image/jpeg;base64," + b64);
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

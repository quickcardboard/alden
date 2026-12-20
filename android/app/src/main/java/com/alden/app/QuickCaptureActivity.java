package com.alden.app;

import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewParent;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

public class QuickCaptureActivity extends BridgeActivity {

    @Override
    public void setTheme(int resid) {
        // Capacitor's BridgeActivity.onCreate() forces AppTheme_NoActionBar,
        // which clobbers our translucent window theme into an opaque gray screen.
        super.setTheme(R.style.AppTheme_TransparentOverlay);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AldenWidgetPlugin.class);
        super.onCreate(savedInstanceState);
        applyTranslucentBlurWindow();
        captureOverlayIntent(getIntent(), false);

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

    private void captureOverlayIntent(Intent intent, boolean dispatchNow) {
        if (intent == null) return;
        String action = intent.getStringExtra("alden_action");
        if (action == null || action.isEmpty()) action = "capture";
        String mode = intent.getStringExtra("alden_mode");
        String entryId = intent.getStringExtra("alden_entry_id");
        if (mode == null || mode.isEmpty()) mode = "auto";
        if (entryId == null) entryId = "";

        intent.removeExtra("alden_action");
        intent.removeExtra("alden_mode");
        intent.removeExtra("alden_entry_id");

        AldenWidgetPlugin.setPendingLaunch(action, mode, entryId, true);

        if (dispatchNow && getBridge() != null && getBridge().getWebView() != null) {
            try {
                JSONObject detail = new JSONObject();
                detail.put("action", action);
                detail.put("mode", mode);
                detail.put("entryId", entryId);
                detail.put("overlayOnly", true);
                final String js = "window.dispatchEvent(new CustomEvent('alden-widget-launch', { detail: "
                        + detail.toString() + " }));";
                getBridge().getWebView().post(() ->
                        getBridge().getWebView().evaluateJavascript(js, null));
            } catch (Exception ignored) {
            }
        }
    }
}

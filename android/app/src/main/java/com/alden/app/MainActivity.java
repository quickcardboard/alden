package com.alden.app;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private int lastInsetTopPx = 0;
    private int lastInsetBottomPx = 0;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AldenWidgetPlugin.class);
        registerPlugin(AldenCalendarPlugin.class);
        registerPlugin(AldenStoragePlugin.class);
        super.onCreate(savedInstanceState);
        captureWidgetIntent(getIntent(), false);
        installSafeAreaInsetBridge();

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    WebView wv = getBridge().getWebView();
                    wv.post(() -> wv.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('alden-app-back'));",
                            null));
                } else {
                    moveTaskToBack(true);
                }
            }
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        injectSafeAreaInsets();
    }

    private void installSafeAreaInsetBridge() {
        ViewCompat.setOnApplyWindowInsetsListener(getWindow().getDecorView(), (v, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            lastInsetTopPx = bars.top;
            lastInsetBottomPx = bars.bottom;
            injectSafeAreaInsets();
            return insets;
        });
        getWindow().getDecorView().postDelayed(this::injectSafeAreaInsets, 350);
    }

    private void injectSafeAreaInsets() {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        float density = getResources().getDisplayMetrics().density;
        if (density <= 0f) density = 1f;
        int topDp = Math.round(lastInsetTopPx / density);
        int botDp = Math.round(lastInsetBottomPx / density);
        final String js = "document.documentElement.style.setProperty('--alden-safe-top','" + topDp
                + "px');document.documentElement.style.setProperty('--alden-safe-bottom','" + botDp + "px');";
        WebView wv = getBridge().getWebView();
        wv.post(() -> wv.evaluateJavascript(js, null));
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureWidgetIntent(intent, true);
    }

    private void captureWidgetIntent(Intent intent, boolean dispatchNow) {
        if (intent == null) return;
        String action = intent.getStringExtra("alden_action");
        if (action == null || action.isEmpty()) return;
        String mode = intent.getStringExtra("alden_mode");
        String entryId = intent.getStringExtra("alden_entry_id");
        if (mode == null || mode.isEmpty()) mode = "auto";
        if (entryId == null) entryId = "";

        intent.removeExtra("alden_action");
        intent.removeExtra("alden_mode");
        intent.removeExtra("alden_entry_id");

        AldenWidgetPlugin.setPendingLaunch(action, mode, entryId, false);

        if (dispatchNow && getBridge() != null && getBridge().getWebView() != null) {
            try {
                JSONObject detail = new JSONObject();
                detail.put("action", action);
                detail.put("mode", mode);
                detail.put("entryId", entryId);
                final String js = "window.dispatchEvent(new CustomEvent('alden-widget-launch', { detail: "
                        + detail.toString() + " }));";
                getBridge().getWebView().post(() ->
                        getBridge().getWebView().evaluateJavascript(js, null));
            } catch (Exception ignored) {
            }
        }
    }
}

package com.alden.app;

import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

public class QuickCaptureActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AldenWidgetPlugin.class);
        super.onCreate(savedInstanceState);
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setBackgroundColor(Color.TRANSPARENT);
        }
        captureOverlayIntent(getIntent(), false);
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

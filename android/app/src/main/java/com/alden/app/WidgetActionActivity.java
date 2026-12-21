package com.alden.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;

import org.json.JSONArray;
import org.json.JSONObject;

public class WidgetActionActivity extends Activity {

    private static final long DOUBLE_TAP_WINDOW_MS = 750L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        handleIntent(getIntent());
        finish();
        overridePendingTransition(0, 0);
    }

    private void handleIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getStringExtra("alden_action");
        String entryId = intent.getStringExtra("alden_entry_id");
        if (action == null || entryId == null || entryId.isEmpty()) return;

        SharedPreferences prefs = getSharedPreferences(AldenWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);

        if ("toggle_todo".equals(action)) {
            handleToggleTodo(prefs, entryId);
            return;
        }

        if ("edit".equals(action)) {
            long now = System.currentTimeMillis();
            String lastId = prefs.getString(AldenWidgetProvider.KEY_LAST_TAP_ID, "");
            long lastTime = prefs.getLong(AldenWidgetProvider.KEY_LAST_TAP_TIME, 0L);

            if (entryId.equals(lastId) && (now - lastTime) <= DOUBLE_TAP_WINDOW_MS) {
                prefs.edit()
                        .remove(AldenWidgetProvider.KEY_LAST_TAP_ID)
                        .remove(AldenWidgetProvider.KEY_LAST_TAP_TIME)
                        .apply();
                Intent qc = new Intent(this, QuickCaptureActivity.class);
                qc.setAction("com.alden.app.WIDGET_EDIT");
                qc.setData(android.net.Uri.parse("alden://widget/edit/" + android.net.Uri.encode(entryId)));
                qc.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                qc.putExtra("alden_action", "edit");
                qc.putExtra("alden_entry_id", entryId);
                startActivity(qc);
                overridePendingTransition(0, 0);
            } else {
                prefs.edit()
                        .putString(AldenWidgetProvider.KEY_LAST_TAP_ID, entryId)
                        .putLong(AldenWidgetProvider.KEY_LAST_TAP_TIME, now)
                        .apply();
            }
        }
    }

    private void handleToggleTodo(SharedPreferences prefs, String entryId) {
        try {
            String rawEntries = prefs.getString(AldenWidgetProvider.KEY_ENTRIES, "[]");
            JSONArray arr = new JSONArray(rawEntries);
            JSONArray updated = new JSONArray();
            boolean changed = false;
            boolean removedFuture = false;
            JSONObject tap = null;

            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj == null) continue;
                if (entryId.equals(obj.optString("id", "")) && "todo".equals(obj.optString("type", ""))) {
                    boolean nextArchived = !obj.optBoolean("archived", false);
                    obj.put("archived", nextArchived);
                    // Record the desired end state, not "toggle", so applying the
                    // same tap twice can't undo it (see consumeNativeWidgetToggles).
                    tap = new JSONObject();
                    tap.put("id", entryId);
                    tap.put("done", nextArchived);
                    tap.put("ts", obj.optString("ts", ""));
                    changed = true;
                    if (nextArchived && obj.optBoolean("isFuture", false)) {
                        removedFuture = true;
                    }
                    // Remove newly archived todo from active widget list immediately
                    if (!nextArchived) {
                        updated.put(obj);
                    }
                } else {
                    updated.put(obj);
                }
            }

            // Clean up any duplicate/leading/trailing dividers
            JSONArray cleaned = new JSONArray();
            for (int i = 0; i < updated.length(); i++) {
                JSONObject obj = updated.optJSONObject(i);
                if (obj == null) continue;
                boolean isDiv = obj.optBoolean("isDivider", false) || "divider".equals(obj.optString("type", ""));
                if (isDiv) {
                    if (cleaned.length() == 0) continue;
                    JSONObject prev = cleaned.optJSONObject(cleaned.length() - 1);
                    if (prev != null && (prev.optBoolean("isDivider", false) || "divider".equals(prev.optString("type", "")))) {
                        continue;
                    }
                }
                cleaned.put(obj);
            }
            if (cleaned.length() > 0) {
                JSONObject last = cleaned.optJSONObject(cleaned.length() - 1);
                if (last != null && (last.optBoolean("isDivider", false) || "divider".equals(last.optString("type", "")))) {
                    cleaned.remove(cleaned.length() - 1);
                }
            }

            String rawToggles = prefs.getString(AldenWidgetProvider.KEY_PENDING_TOGGLES, "[]");
            JSONArray toggles = new JSONArray(rawToggles);
            if (tap != null) toggles.put(tap);

            SharedPreferences.Editor ed = prefs.edit();
            if (changed) {
                ed.putString(AldenWidgetProvider.KEY_ENTRIES, cleaned.toString());
            }
            if (removedFuture) {
                int fc = Math.max(0, prefs.getInt(AldenWidgetProvider.KEY_FUTURE_COUNT, 0) - 1);
                ed.putInt(AldenWidgetProvider.KEY_FUTURE_COUNT, fc);
            }
            ed.putString(AldenWidgetProvider.KEY_PENDING_TOGGLES, toggles.toString());
            ed.apply();

            AldenWidgetProvider.refreshAllWidgets(this);
        } catch (Exception ignored) {
        }
    }
}

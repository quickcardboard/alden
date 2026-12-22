package com.alden.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;

import org.json.JSONArray;
import org.json.JSONObject;

public class WidgetActionActivity extends Activity {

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
            handleToggleTodo(this, prefs, entryId, null);
            return;
        }

        if ("tap".equals(action)) {
            handleRowTap(prefs, entryId, intent.getBooleanExtra("alden_can_expand", false));
            return;
        }

        if ("edit".equals(action)) {
            openEditor(entryId);
        }
    }

    // Widgets get no double-tap event, so this activity (no window, finishes at
    // once) compares each row tap with the previous one: a second tap on the
    // same row within DOUBLE_TAP_MS opens the editor; otherwise a tap shows a
    // long row in full or folds it back, and does nothing on a short one.
    private static final long DOUBLE_TAP_MS = 550;

    private void handleRowTap(SharedPreferences prefs, String entryId, boolean canExpand) {
        long now = System.currentTimeMillis();
        String lastId = prefs.getString(AldenWidgetProvider.KEY_LAST_TAP_ID, "");
        long lastAt = prefs.getLong(AldenWidgetProvider.KEY_LAST_TAP_AT, 0);
        boolean lastToggled = prefs.getBoolean(AldenWidgetProvider.KEY_LAST_TAP_TOGGLED, false);
        SharedPreferences.Editor ed = prefs.edit();
        if (entryId.equals(lastId) && now - lastAt >= 0 && now - lastAt < DOUBLE_TAP_MS) {
            ed.remove(AldenWidgetProvider.KEY_LAST_TAP_ID).remove(AldenWidgetProvider.KEY_LAST_TAP_AT)
                    .remove(AldenWidgetProvider.KEY_LAST_TAP_TOGGLED);
            if (lastToggled) toggleExpanded(prefs, ed, entryId); // undo the first tap's fold/unfold
            ed.apply();
            if (lastToggled) AldenWidgetProvider.refreshLists(this);
            openEditor(entryId);
            return;
        }
        ed.putString(AldenWidgetProvider.KEY_LAST_TAP_ID, entryId)
                .putLong(AldenWidgetProvider.KEY_LAST_TAP_AT, now)
                .putBoolean(AldenWidgetProvider.KEY_LAST_TAP_TOGGLED, canExpand);
        if (canExpand) toggleExpanded(prefs, ed, entryId);
        ed.apply();
        if (canExpand) AldenWidgetProvider.refreshLists(this);
    }

    private static void toggleExpanded(SharedPreferences prefs, SharedPreferences.Editor ed, String entryId) {
        java.util.LinkedHashSet<String> set = new java.util.LinkedHashSet<>();
        for (String x : prefs.getString(AldenWidgetProvider.KEY_EXPANDED, "").split(",")) {
            if (!x.isEmpty()) set.add(x);
        }
        if (!set.remove(entryId)) set.add(entryId);
        while (set.size() > 20) set.remove(set.iterator().next());
        ed.putString(AldenWidgetProvider.KEY_EXPANDED, android.text.TextUtils.join(",", set));
    }

    private void openEditor(String entryId) {
        Intent qc = new Intent(this, QuickCaptureActivity.class);
        qc.setAction("com.alden.app.WIDGET_EDIT");
        qc.setData(android.net.Uri.parse("alden://widget/edit/" + android.net.Uri.encode(entryId)));
        qc.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        qc.putExtra("alden_action", "edit");
        qc.putExtra("alden_entry_id", entryId);
        startActivity(qc);
        overridePendingTransition(0, 0);
    }

    /** Done on a reminder. ts is the occurrence it was for; the row may not be in the widget. */
    static void markDone(Context ctx, String entryId, String ts) {
        handleToggleTodo(ctx, ctx.getSharedPreferences(AldenWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE), entryId, ts);
    }

    private static void handleToggleTodo(Context ctx, SharedPreferences prefs, String entryId, String doneTs) {
        try {
            String rawEntries = prefs.getString(AldenWidgetProvider.KEY_ENTRIES, "[]");
            JSONArray arr = new JSONArray(rawEntries);
            JSONArray updated = new JSONArray();
            boolean changed = false;
            boolean removedFuture = false;
            boolean restoredFuture = false;
            JSONObject tap = null;

            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj == null) continue;
                if (entryId.equals(obj.optString("id", "")) && "todo".equals(obj.optString("type", ""))) {
                    boolean nextArchived = doneTs != null || !obj.optBoolean("archived", false);
                    if (doneTs != null && obj.optBoolean("archived", false)) return; // already ticked here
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
                    if (!nextArchived && obj.has("doneAt") && obj.optBoolean("isFuture", false)) {
                        restoredFuture = true;
                    }
                    // Keep the row for a moment, ticked and struck through, so the
                    // check-off is visible (and a second tap can undo it); the
                    // purge below drops it once DONE_LINGER_MS has passed.
                    if (nextArchived) obj.put("doneAt", System.currentTimeMillis());
                    else obj.remove("doneAt");
                    updated.put(obj);
                } else {
                    updated.put(obj);
                }
            }

            if (doneTs != null) {
                tap = new JSONObject().put("id", entryId).put("done", true).put("ts", doneTs);
            }
            if (tap != null && tap.optBoolean("done", false)) Reminders.cancelShown(ctx, entryId);

            // Clean up any empty (duplicate or trailing) dividers
            JSONArray cleaned = new JSONArray();
            for (int i = 0; i < updated.length(); i++) {
                JSONObject obj = updated.optJSONObject(i);
                if (obj == null) continue;
                boolean isDiv = obj.optBoolean("isDivider", false) || "divider".equals(obj.optString("type", ""));
                if (isDiv) {
                    // Two in a row: the first has nothing under it. Keep the later one.
                    if (cleaned.length() > 0 && AldenWidgetProvider.isDivider(cleaned.optJSONObject(cleaned.length() - 1))) {
                        cleaned.remove(cleaned.length() - 1);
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
            if (tap != null) {
                // Un-ticking a check-off the app has not picked up yet cancels it.
                boolean cancelled = false;
                if (!tap.optBoolean("done", true)) {
                    for (int i = toggles.length() - 1; i >= 0; i--) {
                        JSONObject q = toggles.optJSONObject(i);
                        if (q != null && entryId.equals(q.optString("id", "")) && q.optBoolean("done", false)) {
                            toggles.remove(i);
                            cancelled = true;
                            break;
                        }
                    }
                }
                if (!cancelled) toggles.put(tap);
            }

            SharedPreferences.Editor ed = prefs.edit();
            if (changed) {
                ed.putString(AldenWidgetProvider.KEY_ENTRIES, cleaned.toString());
            }
            if (removedFuture || restoredFuture) {
                int fc = Math.max(0, prefs.getInt(AldenWidgetProvider.KEY_FUTURE_COUNT, 0) + (restoredFuture ? 1 : -1));
                ed.putInt(AldenWidgetProvider.KEY_FUTURE_COUNT, fc);
            }
            ed.putString(AldenWidgetProvider.KEY_PENDING_TOGGLES, toggles.toString());
            ed.apply();

            AldenWidgetProvider.refreshAllWidgets(ctx);
            if (tap != null && tap.optBoolean("done", false)) {
                AldenWidgetProvider.scheduleDonePurge(ctx.getApplicationContext());
            }
        } catch (Exception ignored) {
        }
    }
}

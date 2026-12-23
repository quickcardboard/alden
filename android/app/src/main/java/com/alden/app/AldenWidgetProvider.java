package com.alden.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;

public class AldenWidgetProvider extends AppWidgetProvider {

    public static final String PREFS_NAME = "alden_widget_prefs";
    public static final String KEY_ENTRIES = "entries_json";
    public static final String KEY_MODE = "widget_mode";
    public static final String KEY_FUTURE_COUNT = "future_count";
    public static final String KEY_ACCENT = "widget_accent";
    public static final String KEY_COLOR_MODE = "color_mode"; // system | light | dark
    public static final String KEY_CHARACTER = "widget_character";
    public static final String KEY_LOGO_BG = "widget_logo_bg";
    public static final String KEY_LOGO_GROUND = "widget_logo_ground";
    public static final String KEY_FONT_SCALE = "widget_font_scale";
    public static final String KEY_AUTO_LOG = "auto_log";
    public static final String KEY_LOG_COLOR = "log_color";
    public static final String KEY_H24 = "h24";
    public static final String KEY_PENDING_TOGGLES = "pending_toggles";
    /** Comma-separated ids of rows shown in full (toggled by a tap on the row). */
    public static final String KEY_EXPANDED = "expanded_ids";
    public static final String KEY_LAST_TAP_ID = "last_tap_id";
    public static final String KEY_LAST_TAP_AT = "last_tap_at";
    public static final String KEY_LAST_TAP_TOGGLED = "last_tap_toggled";
    public static final String ACTION_CYCLE_MODE = "com.alden.app.ACTION_CYCLE_MODE";
    public static final String ACTION_NOOP = "com.alden.app.ACTION_NOOP";

    private static final String[] MODES = new String[] { "auto", "log", "notes", "todo" };

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        if (ACTION_NOOP.equals(action)) {
            return;
        }
        if (ACTION_CYCLE_MODE.equals(action)) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String current = prefs.getString(KEY_MODE, "auto");
            int idx = 0;
            for (int i = 0; i < MODES.length; i++) {
                if (MODES[i].equals(current)) {
                    idx = i;
                    break;
                }
            }
            String next = MODES[(idx + 1) % MODES.length];
            prefs.edit().putString(KEY_MODE, next).apply();
            refreshAllWidgets(context);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId);
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(
            Context context,
            AppWidgetManager appWidgetManager,
            int appWidgetId,
            Bundle newOptions) {
        updateWidget(context, appWidgetManager, appWidgetId);
    }

    /** Re-reads the list only (keeps its scroll position). */
    public static void refreshLists(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, AldenWidgetProvider.class));
        if (ids == null || ids.length == 0) return;
        mgr.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);
    }

    /** How long a row ticked off in the widget stays visible (ticked, struck through). */
    public static final long DONE_LINGER_MS = 1600;

    private static final android.os.Handler PURGE_HANDLER = new android.os.Handler(android.os.Looper.getMainLooper());
    private static Runnable pendingPurge;

    /** Runs finishDone once DONE_LINGER_MS has passed. If the process dies first,
     *  AldenWidgetService does it on its next load anyway. */
    public static void scheduleDonePurge(final Context appContext) {
        if (pendingPurge != null) PURGE_HANDLER.removeCallbacks(pendingPurge);
        pendingPurge = () -> {
            pendingPurge = null;
            if (purgeDone(appContext)) refreshAllWidgets(appContext);
        };
        PURGE_HANDLER.postDelayed(pendingPurge, DONE_LINGER_MS + 50);
    }

    public static boolean isDoneExpired(org.json.JSONObject obj, long now) {
        return obj != null && obj.optBoolean("archived", false) && obj.has("doneAt")
                && now - obj.optLong("doneAt", 0) >= DONE_LINGER_MS;
    }

    /** An upcoming row whose time has come moves from "Later today" to overdue, under Today. */
    static void markDue(Context context, String id, String ts) {
        try {
            android.content.SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            org.json.JSONArray arr = new org.json.JSONArray(prefs.getString(KEY_ENTRIES, "[]"));
            org.json.JSONObject row = null;
            java.util.ArrayList<org.json.JSONObject> rest = new java.util.ArrayList<>();
            for (int i = 0; i < arr.length(); i++) {
                org.json.JSONObject o = arr.getJSONObject(i);
                if (row == null && id.equals(o.optString("id")) && ts.equals(o.optString("ts")) && o.optBoolean("isFuture")) row = o;
                else rest.add(o);
            }
            if (row == null) return;
            row.put("isFuture", false).put("isOverdue", true);
            int at = 0;
            for (int i = 0; i < rest.size(); i++) if (rest.get(i).optBoolean("isToday")) at = i + 1;
            rest.add(at, row);
            prefs.edit().putString(KEY_ENTRIES, new org.json.JSONArray(rest).toString())
                    .putInt(KEY_FUTURE_COUNT, Math.max(0, prefs.getInt(KEY_FUTURE_COUNT, 0) - 1)).apply();
            refreshAllWidgets(context);
        } catch (org.json.JSONException ignored) {
            // the app writes a fresh list when it next opens
        }
    }

    /**
     * Rows ticked off more than DONE_LINGER_MS ago become a "Completed" log at the
     * top of Today, as the app will write it when it next opens (or just go, when
     * that is switched off). Returns null when there is nothing to do.
     */
    static org.json.JSONArray finishDone(org.json.JSONArray arr, android.content.SharedPreferences prefs, long now) throws org.json.JSONException {
        java.util.ArrayList<org.json.JSONObject> rows = new java.util.ArrayList<>();
        java.util.ArrayList<org.json.JSONObject> done = new java.util.ArrayList<>();
        for (int i = 0; i < arr.length(); i++) {
            org.json.JSONObject o = arr.optJSONObject(i);
            if (o != null) (isDoneExpired(o, now) ? done : rows).add(o);
        }
        if (done.isEmpty()) return null;
        if (prefs.getBoolean(KEY_AUTO_LOG, true)) {
            int at = -1, afterUpcoming = 0;
            for (int i = 0; i < rows.size(); i++) {
                if (rows.get(i).optBoolean("isToday")) at = i + 1;
                if (rows.get(i).optBoolean("isFuture")) afterUpcoming = i + 1;
            }
            if (at < 0) { // it went with its last row
                rows.add(afterUpcoming, new org.json.JSONObject().put("isDivider", true).put("type", "divider").put("label", "Today").put("isToday", true));
                at = afterUpcoming + 1;
            }
            // Below the open to-dos, which come first.
            while (at < rows.size() && !isDivider(rows.get(at))
                    && (rows.get(at).optBoolean("isOverdue") || "undated".equals(rows.get(at).optString("dayKey")))) at++;
            for (org.json.JSONObject o : done) {
                java.util.Date when = new java.util.Date(o.optLong("doneAt", now));
                java.util.Locale us = java.util.Locale.US;
                String time = prefs.getBoolean(KEY_H24, false) ? new java.text.SimpleDateFormat("HH:mm", us).format(when)
                        : new java.text.SimpleDateFormat("h:mm", us).format(when) + (when.getHours() < 12 ? "a" : "p");
                rows.add(at, new org.json.JSONObject()
                        .put("id", "completed:" + o.optString("id")).put("type", "log")
                        .put("text", "Completed: " + o.optString("text")).put("full", "Completed: " + o.optString("full", o.optString("text")))
                        .put("time", time).put("dayKey", new java.text.SimpleDateFormat("yyyy-MM-dd", us).format(when))
                        .put("color", prefs.getString(KEY_LOG_COLOR, "#4D7C6F")));
            }
        }
        return new org.json.JSONArray(rows);
    }

    static boolean purgeDone(Context context) {
        try {
            android.content.SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            org.json.JSONArray arr = new org.json.JSONArray(prefs.getString(KEY_ENTRIES, "[]"));
            org.json.JSONArray next = finishDone(arr, prefs, System.currentTimeMillis());
            if (next != null) prefs.edit().putString(KEY_ENTRIES, next.toString()).apply();
            org.json.JSONArray kept = next != null ? next : arr;
            for (int i = 0; i < kept.length(); i++) {
                org.json.JSONObject o = kept.optJSONObject(i);
                if (o != null && o.optBoolean("archived", false) && o.has("doneAt")) { scheduleDonePurge(context); break; }
            }
            return next != null;
        } catch (Exception e) {
            return false;
        }
    }

    public static void refreshAllWidgets(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, AldenWidgetProvider.class));
        if (ids == null || ids.length == 0) return;
        mgr.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);
        for (int id : ids) {
            updateWidget(context, mgr, id);
        }
    }

    private static String modeLabel(String mode) {
        if ("log".equals(mode)) return "Log";
        if ("notes".equals(mode)) return "Notes";
        if ("todo".equals(mode)) return "To-Do";
        return "Auto";
    }

    private static String modePlaceholder(String mode) {
        if ("log".equals(mode)) return "Log what happened...";
        if ("notes".equals(mode)) return "Capture a note...";
        if ("todo".equals(mode)) return "Add a to-do...";
        return "Quick capture...";
    }

    private static float triggerTextSp(String fontScale) {
        if ("sm".equals(fontScale)) return 12f;
        if ("lg".equals(fontScale)) return 15f;
        if ("xl".equals(fontScale)) return 16.5f;
        return 13.5f;
    }

    private static float pillTextSp(String fontScale) {
        if ("sm".equals(fontScale)) return 11f;
        if ("lg".equals(fontScale)) return 13f;
        if ("xl".equals(fontScale)) return 14f;
        return 12f;
    }

    private static PendingIntent makeActivityPendingIntent(
            Context context,
            Class<?> targetActivity,
            int requestCode,
            String action,
            String mode) {
        Intent intent = new Intent(context, targetActivity);
        intent.setAction("com.alden.app.WIDGET_" + action.toUpperCase(java.util.Locale.US));
        intent.setData(Uri.parse("alden://widget/" + action + "/" + requestCode));
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        intent.putExtra("alden_action", action);
        intent.putExtra("alden_mode", mode);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if ("voice".equals(action)) {
            // Mutable so the launcher can add where the button is (getSourceBounds);
            // the target is one of our own, unexported activities.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) flags |= PendingIntent.FLAG_MUTABLE;
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getActivity(context, requestCode, intent, flags);
    }

    static void updateWidget(Context context, AppWidgetManager mgr, int appWidgetId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String mode = prefs.getString(KEY_MODE, "auto");
        String fontScale = prefs.getString(KEY_FONT_SCALE, "md");
        String accentStr = prefs.getString(KEY_ACCENT, "#4D7C6F");
        int accentColor = android.graphics.Color.parseColor("#4D7C6F");
        try {
            accentColor = android.graphics.Color.parseColor(accentStr);
        } catch (Exception ignored) {
        }

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.alden_widget);
        views.setTextViewText(R.id.widget_mode_pill, modeLabel(mode));
        views.setTextColor(R.id.widget_mode_pill, accentColor);
        views.setTextViewTextSize(R.id.widget_mode_pill, TypedValue.COMPLEX_UNIT_SP, pillTextSp(fontScale));
        views.setInt(R.id.widget_mic_btn, "setColorFilter", accentColor);
        views.setInt(R.id.widget_logo_bg, "setColorFilter", colorOr(prefs.getString(KEY_LOGO_BG, ""), "#8FD8BB"));
        views.setInt(R.id.widget_logo_ground, "setColorFilter", colorOr(prefs.getString(KEY_LOGO_GROUND, ""), "#5FBD99"));
        views.setImageViewResource(R.id.widget_logo_figure, "puppy".equals(prefs.getString(KEY_CHARACTER, "cat"))
                ? R.drawable.ic_widget_puppy : R.drawable.ic_widget_cat);
        views.setTextViewText(R.id.widget_input_trigger, modePlaceholder(mode));
        views.setTextViewTextSize(R.id.widget_input_trigger, TypedValue.COMPLEX_UNIT_SP, triggerTextSp(fontScale));

        Bundle opts = mgr.getAppWidgetOptions(appWidgetId);
        int minHeight = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0) : 0;
        boolean compact = minHeight > 0 && minHeight < 95;
        views.setViewVisibility(R.id.widget_list_container, compact ? View.GONE : View.VISIBLE);

        // Open App button -> MainActivity
        views.setOnClickPendingIntent(
                R.id.widget_open_app,
                makeActivityPendingIntent(context, MainActivity.class, 100, "app", mode));

        // Mode pill cycles Auto -> Log -> Notes -> To-Do right on the home screen
        int immFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            immFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        Intent cycleIntent = new Intent(context, AldenWidgetProvider.class);
        cycleIntent.setAction(ACTION_CYCLE_MODE);
        PendingIntent cyclePi = PendingIntent.getBroadcast(context, 101, cycleIntent, immFlags);
        views.setOnClickPendingIntent(R.id.widget_mode_pill, cyclePi);

        // Input trigger, Camera, and Voice -> transparent QuickCaptureActivity floating over home screen
        views.setOnClickPendingIntent(
                R.id.widget_input_trigger,
                makeActivityPendingIntent(context, QuickCaptureActivity.class, 102, "capture", mode));
        views.setOnClickPendingIntent(
                R.id.widget_cam_btn,
                makeActivityPendingIntent(context, QuickCaptureActivity.class, 103, "camera", mode));
        views.setOnClickPendingIntent(
                R.id.widget_mic_btn,
                makeActivityPendingIntent(context, QuickCaptureActivity.class, 104, "voice", mode));

        // Blank areas explicitly do nothing (prevents launchers from falling back to opening MainActivity)
        Intent noopIntent = new Intent(context, AldenWidgetProvider.class);
        noopIntent.setAction(ACTION_NOOP);
        PendingIntent noopPi = PendingIntent.getBroadcast(context, 106, noopIntent, immFlags);
        views.setOnClickPendingIntent(R.id.widget_root, noopPi);
        views.setOnClickPendingIntent(R.id.widget_list_container, noopPi);
        views.setOnClickPendingIntent(R.id.widget_empty, noopPi);

        // Scrollable RemoteViewsService list adapter
        Intent svcIntent = new Intent(context, AldenWidgetService.class);
        svcIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        svcIntent.setData(Uri.parse(svcIntent.toUri(Intent.URI_INTENT_SCHEME)));
        views.setRemoteAdapter(R.id.widget_list, svcIntent);
        views.setEmptyView(R.id.widget_list, R.id.widget_empty);

        // Route list item taps through WidgetActionActivity: tap the circle = complete,
        // tap the row = show it in full, double-tap the row = edit
        Intent templateIntent = new Intent(context, WidgetActionActivity.class);
        templateIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int tplFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            tplFlags |= PendingIntent.FLAG_MUTABLE;
        }
        PendingIntent templatePi = PendingIntent.getActivity(context, 105, templateIntent, tplFlags);
        views.setPendingIntentTemplate(R.id.widget_list, templatePi);

        int futureCount = prefs.getInt(KEY_FUTURE_COUNT, 0);
        if (("auto".equals(mode) || "todo".equals(mode)) && futureCount > 0) {
            int today = todayPosition(prefs.getString(KEY_ENTRIES, "[]"));
            if (today > 0) views.setScrollPosition(R.id.widget_list, today + 1);
        }

        mgr.updateAppWidget(appWidgetId, views);
    }

    static int colorOr(String hex, String fallback) {
        try {
            return android.graphics.Color.parseColor(hex);
        } catch (Exception e) {
            return android.graphics.Color.parseColor(fallback);
        }
    }

    static boolean isDivider(org.json.JSONObject obj) {
        return obj != null && (obj.optBoolean("isDivider", false) || "divider".equals(obj.optString("type", "")));
    }

    /** Row of the "Today" separator: past the upcoming rows and their dates. */
    private static int todayPosition(String rawEntries) {
        try {
            org.json.JSONArray arr = new org.json.JSONArray(rawEntries);
            for (int i = 0; i < arr.length(); i++) {
                org.json.JSONObject obj = arr.optJSONObject(i);
                if (obj != null && isDivider(obj) && obj.optBoolean("isToday", false)) return i;
            }
        } catch (Exception ignored) {
        }
        return 0;
    }
}

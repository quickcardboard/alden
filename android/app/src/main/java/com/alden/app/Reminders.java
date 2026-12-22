package com.alden.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.service.notification.StatusBarNotification;

import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Reminders, kept on the phone so they survive a restart. The app hands over the
 * full list (store); one alarm is set for the soonest. When it goes off, run()
 * shows everything due and sets the next one. Items:
 *   { id, ts, title, body, triggerMs, done, snoozed? }
 * ts names the occurrence, as in the widget's check-offs.
 */
final class Reminders {

    static final String ACTION_RUN = "com.alden.app.REMINDERS_RUN";
    static final String ACTION_DONE = "com.alden.app.REMINDER_DONE";
    static final String ACTION_SNOOZE = "com.alden.app.REMINDER_SNOOZE";
    static final String EXTRA_ITEM = "alden_reminder";
    static final String CHANNEL_ID = "alden_reminders";

    static final long SNOOZE_MS = 60 * 60 * 1000L;
    /** Missed while the phone was off: still shown if it is no older than this. */
    static final long LATE_MS = 24 * 60 * 60 * 1000L;

    private static final String PREFS = "alden_notif_prefs";
    private static final String KEY_ITEMS = "reminders";
    private static final String KEY_OLD_CODES = "scheduled_codes"; // up to 17.12: one alarm per item
    private static final String TAG_PREFIX = "reminder:";

    private Reminders() {
    }

    // --- Called by the app: the new list replaces the old one ---
    static synchronized void store(Context ctx, JSONArray items, JSONArray live) throws JSONException {
        cancelOldAlarms(ctx);
        long now = System.currentTimeMillis();
        JSONArray next = new JSONArray();
        for (int i = 0; i < items.length(); i++) {
            JSONObject o = items.optJSONObject(i);
            if (o != null) next.put(o);
        }
        JSONArray old = load(ctx);
        for (int i = 0; i < old.length(); i++) {
            JSONObject o = old.optJSONObject(i);
            // Snoozed ones, and ones due this minute that have not been shown yet
            if (o != null && (o.optBoolean("snoozed") || o.optLong("triggerMs") <= now) && isLive(live, o.optString("id"), o.optString("ts"))) next.put(o);
        }
        save(ctx, next);
        // Take down what has been dealt with in the app
        NotificationManager nm = manager(ctx);
        for (StatusBarNotification s : nm.getActiveNotifications()) {
            Bundle extras = s.getNotification().extras;
            if (s.getTag() == null || !s.getTag().startsWith(TAG_PREFIX) || extras == null) continue;
            if (!isLive(live, s.getTag().substring(TAG_PREFIX.length()), extras.getString("alden_ts", ""))) nm.cancel(s.getTag(), 0);
        }
        run(ctx);
    }

    /** Still open, and (for a repeating one) this occurrence not yet done. ISO times compare as text. */
    private static boolean isLive(JSONArray live, String id, String ts) {
        for (int i = 0; i < live.length(); i++) {
            JSONObject o = live.optJSONObject(i);
            if (o == null || !id.equals(o.optString("id"))) continue;
            String current = o.optString("ts");
            return o.optBoolean("repeats") ? ts.compareTo(current) >= 0 : ts.equals(current);
        }
        return false;
    }

    // --- Alarm, phone restart, app update: show what is due, set the next alarm ---
    static synchronized void run(Context ctx) {
        long now = System.currentTimeMillis();
        long next = Long.MAX_VALUE;
        JSONArray items = load(ctx), keep = new JSONArray();
        for (int i = 0; i < items.length(); i++) {
            JSONObject o = items.optJSONObject(i);
            if (o == null) continue;
            long at = o.optLong("triggerMs");
            if (at > now) {
                keep.put(o);
                next = Math.min(next, at);
            } else if (now - at <= LATE_MS && !tickedInWidget(ctx, o)) {
                show(ctx, o);
            }
        }
        if (keep.length() != items.length()) save(ctx, keep);
        setAlarm(ctx, next);
    }

    static synchronized void snooze(Context ctx, JSONObject item) throws JSONException {
        cancelShown(ctx, item.optString("id"));
        JSONArray items = load(ctx), keep = new JSONArray();
        for (int i = 0; i < items.length(); i++) {
            JSONObject o = items.optJSONObject(i);
            if (o != null && !(o.optBoolean("snoozed") && o.optString("id").equals(item.optString("id")))) keep.put(o);
        }
        keep.put(new JSONObject(item.toString()).put("snoozed", true).put("triggerMs", System.currentTimeMillis() + SNOOZE_MS));
        save(ctx, keep);
        run(ctx);
    }

    /** Queued like a check-off in the widget; the app applies it (consumeNativeWidgetToggles). */
    static void done(Context ctx, JSONObject item) {
        cancelShown(ctx, item.optString("id"));
        WidgetActionActivity.markDone(ctx, item.optString("id"), item.optString("ts"));
        AldenWidgetPlugin.reminderDone();
    }

    static void cancelShown(Context ctx, String id) {
        manager(ctx).cancel(TAG_PREFIX + id, 0);
    }

    private static boolean tickedInWidget(Context ctx, JSONObject item) {
        try {
            JSONArray taps = new JSONArray(ctx.getSharedPreferences(AldenWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE)
                    .getString(AldenWidgetProvider.KEY_PENDING_TOGGLES, "[]"));
            for (int i = 0; i < taps.length(); i++) {
                JSONObject t = taps.optJSONObject(i);
                if (t != null && t.optBoolean("done") && item.optString("id").equals(t.optString("id"))
                        && item.optString("ts").equals(t.optString("ts"))) return true;
            }
        } catch (JSONException ignored) {
        }
        return false;
    }

    private static void show(Context ctx, JSONObject item) {
        String id = item.optString("id");
        NotificationManager nm = manager(ctx);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Alden Reminders", NotificationManager.IMPORTANCE_DEFAULT);
            channel.setDescription("Scheduled to-do and reminder alerts from Alden");
            nm.createNotificationChannel(channel);
        }
        Intent open = new Intent(ctx, MainActivity.class)
                .setData(Uri.parse("alden://reminder/show/" + Uri.encode(id)))
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra("alden_action", "show")
                .putExtra("alden_entry_id", id);
        Bundle extras = new Bundle();
        extras.putString("alden_ts", item.optString("ts"));
        String body = item.optString("body");
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_alden_notification)
                .setContentTitle(item.optString("title", "Alden Reminder"))
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setWhen(item.optLong("triggerMs"))
                .setShowWhen(true)
                .setAutoCancel(true)
                .addExtras(extras)
                .setContentIntent(PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        if (item.optBoolean("done")) b.addAction(0, "Done", button(ctx, ACTION_DONE, id, item));
        b.addAction(0, "Snooze 1 hour", button(ctx, ACTION_SNOOZE, id, item));
        Notification n = b.build();
        try {
            nm.notify(TAG_PREFIX + id, 0, n);
        } catch (SecurityException ignored) {
            // Notifications not allowed (the app asks and explains; see checkNotificationPermission)
        }
    }

    /** Alden may be allowed while its "Alden Reminders" category is switched off. */
    static boolean channelOff(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false;
        NotificationChannel c = manager(ctx).getNotificationChannel(CHANNEL_ID);
        return c != null && c.getImportance() == NotificationManager.IMPORTANCE_NONE;
    }

    /** Alden's notifications page in the phone's settings (the app's page before Android 8). */
    static Intent settingsPage(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName());
        }
        return new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", ctx.getPackageName(), null));
    }

    private static PendingIntent button(Context ctx, String action, String id, JSONObject item) {
        Intent i = new Intent(ctx, AldenNotificationReceiver.class)
                .setAction(action)
                .setData(Uri.parse("alden://reminder/" + Uri.encode(id))) // one intent per entry
                .putExtra(EXTRA_ITEM, item.toString());
        return PendingIntent.getBroadcast(ctx, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void setAlarm(Context ctx, long at) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 0,
                new Intent(ctx, AldenNotificationReceiver.class).setAction(ACTION_RUN),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (at == Long.MAX_VALUE) {
            am.cancel(pi);
            return;
        }
        // Exact when Android allows it; otherwise it may come some minutes late.
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                return;
            }
        } catch (SecurityException ignored) {
        }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
    }

    private static void cancelOldAlarms(Context ctx) throws JSONException {
        SharedPreferences prefs = prefs(ctx);
        if (!prefs.contains(KEY_OLD_CODES)) return;
        JSONArray codes = new JSONArray(prefs.getString(KEY_OLD_CODES, "[]"));
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        for (int i = 0; i < codes.length(); i++) {
            am.cancel(PendingIntent.getBroadcast(ctx, codes.optInt(i), new Intent(ctx, AldenNotificationReceiver.class),
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        prefs.edit().remove(KEY_OLD_CODES).apply();
    }

    private static JSONArray load(Context ctx) {
        try {
            return new JSONArray(prefs(ctx).getString(KEY_ITEMS, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    private static void save(Context ctx, JSONArray items) {
        prefs(ctx).edit().putString(KEY_ITEMS, items.toString()).commit(); // the process may end right after
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static NotificationManager manager(Context ctx) {
        return (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
    }
}

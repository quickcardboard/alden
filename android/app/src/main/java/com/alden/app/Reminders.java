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
import android.view.View;
import android.widget.RemoteViews;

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
    static final String CHANNEL_ID = "alden_reminders_popup";
    private static final String OLD_CHANNEL_ID = "alden_reminders"; // up to 17.13: silent in the shade, and that can't be changed

    static final long SNOOZE_MS = 60 * 60 * 1000L;
    /** Missed while the phone was off: still shown if it is no older than this. */
    static final long LATE_MS = 24 * 60 * 60 * 1000L;

    private static final String PREFS = "alden_notif_prefs";
    private static final String KEY_ITEMS = "reminders";
    private static final String KEY_LAST_SHOWN = "last_shown";
    private static final String TEST_ID = "alden-test";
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
        if (TEST_ID.equals(id)) return true;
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
                prefs(ctx).edit().putLong(KEY_LAST_SHOWN, now).apply();
                if (o.optBoolean("due")) AldenWidgetProvider.markDue(ctx, o.optString("id"), o.optString("ts"));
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

    /** The same way as a real one, ten seconds from now. */
    static synchronized void test(Context ctx) throws JSONException {
        save(ctx, load(ctx).put(new JSONObject().put("id", TEST_ID).put("ts", "").put("snoozed", true)
                .put("title", "Test reminder").put("done", false).put("body", "Reminders work on this phone.")
                .put("triggerMs", System.currentTimeMillis() + 10_000)));
        run(ctx);
    }

    /** What Settings > Phone check shows. */
    static JSONObject status(Context ctx) throws JSONException {
        JSONArray items = load(ctx);
        long next = 0;
        for (int i = 0; i < items.length(); i++) {
            long at = items.getJSONObject(i).optLong("triggerMs");
            if (next == 0 || at < next) next = at;
        }
        android.app.ActivityManager activity = (android.app.ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
        return new JSONObject()
                .put("waiting", items.length())
                .put("next", next)
                .put("lastShown", prefs(ctx).getLong(KEY_LAST_SHOWN, 0))
                .put("exact", exact(ctx))
                .put("batteryRestricted", Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && activity.isBackgroundRestricted());
    }

    /** Whether Android lets reminders come at the exact minute. */
    static boolean exact(Context ctx) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S
                || ((AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE)).canScheduleExactAlarms();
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
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Alden Reminders", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("Scheduled to-do and reminder alerts from Alden");
            nm.createNotificationChannel(channel);
            nm.deleteNotificationChannel(OLD_CHANNEL_ID);
        }
        Intent open = new Intent(ctx, MainActivity.class)
                .setData(Uri.parse("alden://reminder/show/" + Uri.encode(id)))
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra("alden_action", "show")
                .putExtra("alden_entry_id", id);
        Bundle extras = new Bundle();
        extras.putString("alden_ts", item.optString("ts"));
        String title = item.optString("title", "Alden Reminder"), body = item.optString("body");
        boolean canDo = item.optBoolean("done");
        PendingIntent done = button(ctx, ACTION_DONE, id, item), snooze = button(ctx, ACTION_SNOOZE, id, item);
        RemoteViews folded = views(ctx, title, body);
        folded.setOnClickPendingIntent(R.id.reminder_done, done);
        folded.setOnClickPendingIntent(R.id.reminder_snooze, snooze);
        folded.setViewVisibility(R.id.reminder_done, canDo ? View.VISIBLE : View.GONE);
        RemoteViews unfolded = views(ctx, title, body); // has Android's own buttons under it
        unfolded.setViewVisibility(R.id.reminder_done, View.GONE);
        unfolded.setViewVisibility(R.id.reminder_snooze, View.GONE);
        unfolded.setInt(R.id.reminder_body, "setMaxLines", 6);
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_alden_notification)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
                .setCustomContentView(folded)
                .setCustomBigContentView(unfolded)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setWhen(item.optLong("triggerMs"))
                .setShowWhen(true)
                .setAutoCancel(true)
                .addExtras(extras)
                .setContentIntent(PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        if (canDo) b.addAction(0, ctx.getString(R.string.reminder_done), done);
        b.addAction(0, ctx.getString(R.string.reminder_snooze), snooze);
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

    private static RemoteViews views(Context ctx, String title, String body) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.reminder);
        v.setTextViewText(R.id.reminder_title, title);
        v.setTextViewText(R.id.reminder_body, body);
        return v;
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
            if (exact(ctx)) {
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

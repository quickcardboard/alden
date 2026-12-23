package com.alden.app;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.accounts.Account;
import android.database.ContentObserver;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;

import java.util.HashSet;
import java.util.Set;
import java.util.TimeZone;

@CapacitorPlugin(
    name = "AldenCalendar",
    permissions = {
        @Permission(
            alias = "calendar",
            strings = {
                Manifest.permission.READ_CALENDAR,
                Manifest.permission.WRITE_CALENDAR
            }
        )
    }
)
public class AldenCalendarPlugin extends Plugin {

    // The phone's calendar changed (Google synced, or another app wrote to it):
    // tell the page, once things settle.
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable announce = () -> {
        if (getBridge() != null) getBridge().triggerWindowJSEvent("alden-calendar-changed");
    };
    private final ContentObserver observer = new ContentObserver(handler) {
        @Override
        public void onChange(boolean selfChange) {
            handler.removeCallbacks(announce);
            handler.postDelayed(announce, 1000);
        }
    };
    private boolean observing = false;

    @Override
    public void load() {
        observe();
    }

    private void observe() {
        if (observing || !hasCalendarPermission()) return;
        try {
            getContext().getContentResolver().registerContentObserver(CalendarContract.Events.CONTENT_URI, true, observer);
            observing = true;
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void handleOnDestroy() {
        handler.removeCallbacks(announce);
        if (observing) getContext().getContentResolver().unregisterContentObserver(observer);
        observing = false;
    }

    /** Asks Google (or whoever owns the calendars) to sync now, both ways. */
    @PluginMethod
    public void requestSync(PluginCall call) {
        if (hasCalendarPermission()) syncAccounts(getContext());
        call.resolve();
    }

    static void syncAccounts(Context ctx) {
        Set<Account> accounts = new HashSet<>();
        try (Cursor c = ctx.getContentResolver().query(CalendarContract.Calendars.CONTENT_URI,
                new String[] { CalendarContract.Calendars.ACCOUNT_NAME, CalendarContract.Calendars.ACCOUNT_TYPE },
                CalendarContract.Calendars.VISIBLE + " = 1", null, null)) {
            while (c != null && c.moveToNext()) {
                String name = c.getString(0), type = c.getString(1);
                if (name == null || name.isEmpty() || type == null || type.isEmpty()
                        || CalendarContract.ACCOUNT_TYPE_LOCAL.equals(type)) continue;
                accounts.add(new Account(name, type));
            }
            Bundle now = new Bundle();
            now.putBoolean(ContentResolver.SYNC_EXTRAS_MANUAL, true);
            now.putBoolean(ContentResolver.SYNC_EXTRAS_EXPEDITED, true);
            for (Account a : accounts) ContentResolver.requestSync(a, CalendarContract.AUTHORITY, now);
        } catch (Exception ignored) {
            // it still syncs, when the phone gets to it
        }
    }

    private boolean hasCalendarPermission() {
        return getPermissionState("calendar") == PermissionState.GRANTED;
    }

    @PluginMethod
    public void checkCalendarPermission(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", hasCalendarPermission());
        call.resolve(ret);
    }

    @PluginMethod
    public void requestCalendarPermission(PluginCall call) {
        if (hasCalendarPermission()) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("calendar", call, "calendarPermissionCallback");
    }

    @PermissionCallback
    private void calendarPermissionCallback(PluginCall call) {
        observe();
        JSObject ret = new JSObject();
        ret.put("granted", hasCalendarPermission());
        call.resolve(ret);
    }

    private static class CalInfo {
        final long id;
        final String name;
        CalInfo(long id, String name) {
            this.id = id;
            this.name = name;
        }
    }

    private CalInfo findWritableCalendar(Context ctx, String preferredIdStr) {
        ContentResolver cr = ctx.getContentResolver();
        String[] projection = new String[] {
            CalendarContract.Calendars._ID,
            CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
            CalendarContract.Calendars.ACCOUNT_TYPE,
            CalendarContract.Calendars.IS_PRIMARY,
            CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL
        };
        String selection = CalendarContract.Calendars.VISIBLE + " = 1 AND "
                + CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL + " >= ?";
        String[] selectionArgs = new String[] {
            String.valueOf(CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR)
        };

        long preferredId = -1L;
        if (preferredIdStr != null && !preferredIdStr.isEmpty()) {
            try { preferredId = Long.parseLong(preferredIdStr); } catch (Exception ignored) {}
        }

        CalInfo googlePrimary = null;
        CalInfo googleAny = null;
        CalInfo anyPrimary = null;
        CalInfo anyWritable = null;

        try (Cursor c = cr.query(CalendarContract.Calendars.CONTENT_URI, projection, selection, selectionArgs, null)) {
            if (c != null) {
                while (c.moveToNext()) {
                    long id = c.getLong(0);
                    String name = c.getString(1);
                    String acctType = c.getString(2);
                    boolean isPrimary = c.getInt(3) == 1;
                    CalInfo info = new CalInfo(id, name != null ? name : "Calendar");
                    if (preferredId > 0L && id == preferredId) return info;
                    boolean isGoogle = "com.google".equals(acctType);

                    if (isGoogle && isPrimary && googlePrimary == null) googlePrimary = info;
                    if (isGoogle && googleAny == null) googleAny = info;
                    if (isPrimary && anyPrimary == null) anyPrimary = info;
                    if (anyWritable == null) anyWritable = info;
                }
            }
        } catch (Exception ignored) {
        }

        if (googlePrimary != null) return googlePrimary;
        if (googleAny != null) return googleAny;
        if (anyPrimary != null) return anyPrimary;
        return anyWritable;
    }

    @PluginMethod
    public void listCalendars(PluginCall call) {
        if (!hasCalendarPermission()) {
            call.reject("Calendar permission not granted");
            return;
        }
        ContentResolver cr = getContext().getContentResolver();
        String[] projection = new String[] {
            CalendarContract.Calendars._ID,
            CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
            CalendarContract.Calendars.ACCOUNT_NAME,
            CalendarContract.Calendars.ACCOUNT_TYPE,
            CalendarContract.Calendars.CALENDAR_COLOR,
            CalendarContract.Calendars.IS_PRIMARY,
            CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL
        };
        JSArray list = new JSArray();
        try (Cursor c = cr.query(
                CalendarContract.Calendars.CONTENT_URI,
                projection,
                CalendarContract.Calendars.VISIBLE + " = 1",
                null,
                CalendarContract.Calendars.IS_PRIMARY + " DESC, " + CalendarContract.Calendars.CALENDAR_DISPLAY_NAME + " ASC")) {
            if (c != null) {
                while (c.moveToNext()) {
                    JSObject obj = new JSObject();
                    obj.put("id", String.valueOf(c.getLong(0)));
                    obj.put("name", c.getString(1) != null ? c.getString(1) : "Calendar");
                    obj.put("accountName", c.getString(2) != null ? c.getString(2) : "");
                    obj.put("accountType", c.getString(3) != null ? c.getString(3) : "");
                    int colorInt = c.getInt(4);
                    obj.put("color", String.format("#%06X", (0xFFFFFF & colorInt)));
                    obj.put("isPrimary", c.getInt(5) == 1);
                    obj.put("canWrite", c.getInt(6) >= CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR);
                    list.put(obj);
                }
            }
        } catch (Exception e) {
            call.reject("Failed to list calendars: " + e.getMessage());
            return;
        }
        JSObject ret = new JSObject();
        ret.put("calendars", list);
        call.resolve(ret);
    }

    @PluginMethod
    public void pullFutureEvents(PluginCall call) {
        if (!hasCalendarPermission()) {
            call.reject("Calendar permission not granted");
            return;
        }
        int daysAhead = Math.max(1, Math.min(365, call.getInt("daysAhead", 60)));
        Set<String> allowedIds = new HashSet<>();
        String calIdsRaw = call.getString("calendarIds", "");
        if (calIdsRaw != null && !calIdsRaw.isEmpty()) {
            try {
                JSONArray arr = new JSONArray(calIdsRaw);
                for (int i = 0; i < arr.length(); i++) {
                    String s = arr.optString(i, "").trim();
                    if (!s.isEmpty()) allowedIds.add(s);
                }
            } catch (Exception ignored) {
            }
        }
        JSArray arrOpt = call.getArray("calendarIds");
        if (arrOpt != null) {
            for (int i = 0; i < arrOpt.length(); i++) {
                String s = arrOpt.optString(i, "").trim();
                if (!s.isEmpty()) allowedIds.add(s);
            }
        }

        long nowMs = System.currentTimeMillis();
        long endWindowMs = nowMs + daysAhead * 86400000L;
        String[] projection = new String[] {
            CalendarContract.Instances.EVENT_ID,
            CalendarContract.Instances.CALENDAR_ID,
            CalendarContract.Instances.TITLE,
            CalendarContract.Instances.DESCRIPTION,
            CalendarContract.Instances.BEGIN,
            CalendarContract.Instances.END,
            CalendarContract.Instances.ALL_DAY,
            CalendarContract.Instances.HAS_ALARM,
            CalendarContract.Instances.SELF_ATTENDEE_STATUS,
            CalendarContract.Instances.RRULE,
            CalendarContract.Instances.ORIGINAL_ID
        };
        JSArray events = new JSArray();
        boolean complete = true;
        try (Cursor c = CalendarContract.Instances.query(
                getContext().getContentResolver(), projection, nowMs, endWindowMs)) {
            if (c == null) complete = false;
            else {
                while (c.moveToNext()) {
                    if (events.length() >= 300) { complete = false; break; }
                    String calId = String.valueOf(c.getLong(1));
                    if (!allowedIds.isEmpty() && !allowedIds.contains(calId)) continue;
                    int selfStatus = c.getInt(8);
                    if (selfStatus == CalendarContract.Attendees.ATTENDEE_STATUS_DECLINED) continue;

                    JSObject ev = new JSObject();
                    ev.put("eventId", String.valueOf(c.getLong(0)));
                    ev.put("calendarId", calId);
                    String title = c.getString(2);
                    ev.put("title", (title != null && !title.trim().isEmpty()) ? title.trim() : "Calendar event");
                    ev.put("description", c.getString(3) != null ? c.getString(3) : "");
                    ev.put("startMs", c.getLong(4));
                    ev.put("endMs", c.getLong(5));
                    ev.put("allDay", c.getInt(6) == 1);
                    ev.put("hasAlarm", c.getInt(7) == 1);
                    ev.put("repeats", c.getString(9) != null || c.getString(10) != null);
                    events.put(ev);
                }
            }
        } catch (Exception e) {
            call.reject("Failed to pull events: " + e.getMessage());
            return;
        }
        JSObject ret = new JSObject();
        ret.put("events", events);
        ret.put("complete", complete); // false: what is missing may still exist
        JSArray calendars = new JSArray();
        try (Cursor c = getContext().getContentResolver().query(CalendarContract.Calendars.CONTENT_URI,
                new String[] { CalendarContract.Calendars._ID }, null, null, null)) {
            while (c != null && c.moveToNext()) calendars.put(String.valueOf(c.getLong(0)));
        } catch (Exception ignored) {
        }
        ret.put("calendars", calendars);
        // Alden's own events, wherever they are now. With no calendars at all
        // (account being set up again) nothing counts as deleted.
        JSArray own = new JSArray();
        try {
            JSONArray check = new JSONArray(call.getString("check", "[]"));
            for (int i = 0; calendars.length() > 0 && i < check.length(); i++) own.put(eventState(check.optString(i)));
        } catch (Exception ignored) {
        }
        ret.put("own", own);
        call.resolve(ret);
    }

    private static final String[] STATE = {
        CalendarContract.Events.TITLE, CalendarContract.Events.DTSTART, CalendarContract.Events.DTEND,
        CalendarContract.Events.ALL_DAY, CalendarContract.Events.DELETED, CalendarContract.Events.STATUS,
        CalendarContract.Events.RRULE, CalendarContract.Events.ORIGINAL_ID, CalendarContract.Events.HAS_ATTENDEE_DATA,
        CalendarContract.Events.ORGANIZER, CalendarContract.Events.OWNER_ACCOUNT, CalendarContract.Events.DESCRIPTION
    };

    /** Where an event is now, or {gone: true}. */
    private JSObject eventState(String id) {
        JSObject ev = new JSObject();
        ev.put("eventId", id);
        try (Cursor c = getContext().getContentResolver().query(
                ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, Long.parseLong(id)), STATE, null, null, null)) {
            if (c == null) return ev;
            boolean gone = !c.moveToFirst() || c.getInt(4) == 1
                    || (!c.isNull(5) && c.getInt(5) == CalendarContract.Events.STATUS_CANCELED);
            ev.put("gone", gone);
            if (gone) return ev;
            ev.put("title", c.getString(0) != null ? c.getString(0) : "");
            ev.put("description", c.getString(11) != null ? c.getString(11) : "");
            ev.put("startMs", c.getLong(1));
            ev.put("endMs", c.getLong(2));
            ev.put("allDay", c.getInt(3) == 1);
            ev.put("repeats", c.getString(6) != null || c.getString(7) != null);
            String organizer = c.getString(9), owner = c.getString(10);
            ev.put("invited", organizer != null && owner != null && !organizer.equalsIgnoreCase(owner));
        }
        return ev;
    }

    /** The same event already there: its link was lost, so use it instead of adding a second. */
    private long findSame(ContentResolver cr, long calendarId, String title, long startMs) {
        try (Cursor c = cr.query(CalendarContract.Events.CONTENT_URI, new String[] { CalendarContract.Events._ID },
                CalendarContract.Events.CALENDAR_ID + " = ? AND " + CalendarContract.Events.TITLE + " = ? AND "
                        + CalendarContract.Events.DTSTART + " = ? AND " + CalendarContract.Events.DELETED + " = 0",
                new String[] { String.valueOf(calendarId), title, String.valueOf(startMs) }, null)) {
            return c != null && c.moveToFirst() ? c.getLong(0) : -1L;
        }
    }

    @PluginMethod
    public void upsertEvent(PluginCall call) {
        if (!hasCalendarPermission()) {
            call.reject("Calendar permission not granted");
            return;
        }
        Context ctx = getContext();
        String preferredCalId = call.getString("calendarId", "");
        CalInfo cal = findWritableCalendar(ctx, preferredCalId);
        if (cal == null) {
            call.reject("No writable calendar found on device");
            return;
        }

        String existingEventId = call.getString("eventId", "");
        String title = call.getString("title", "Alden entry");
        String description = call.getString("description", "");
        Long startMsObj = call.getLong("startMs");
        Long endMsObj = call.getLong("endMs");
        boolean allDay = call.getBoolean("allDay", false);
        boolean notify = call.getBoolean("notify", true);
        String rrule = call.getString("rrule", "");

        long startMs = startMsObj != null ? startMsObj : System.currentTimeMillis();
        long endMs = endMsObj != null ? endMsObj : (allDay ? startMs + 86400000L : startMs + 1800000L);
        if (endMs <= startMs) endMs = startMs + (allDay ? 86400000L : 1800000L);

        ContentValues values = new ContentValues();
        values.put(CalendarContract.Events.CALENDAR_ID, cal.id);
        values.put(CalendarContract.Events.TITLE, title);
        values.put(CalendarContract.Events.DESCRIPTION, description);
        values.put(CalendarContract.Events.DTSTART, startMs);
        values.put(CalendarContract.Events.ALL_DAY, allDay ? 1 : 0);
        values.put(CalendarContract.Events.EVENT_TIMEZONE, allDay ? "UTC" : TimeZone.getDefault().getID());
        if (rrule != null && !rrule.isEmpty()) {
            String duration = allDay
                    ? "P1D"
                    : "PT" + Math.max(15L, (endMs - startMs) / 60000L) + "M";
            values.put(CalendarContract.Events.DURATION, duration);
            values.putNull(CalendarContract.Events.DTEND);
            values.put(CalendarContract.Events.RRULE, rrule);
        } else {
            values.put(CalendarContract.Events.DTEND, endMs);
            values.putNull(CalendarContract.Events.DURATION);
            values.putNull(CalendarContract.Events.RRULE);
        }

        ContentResolver cr = ctx.getContentResolver();
        long eventId = -1L;
        boolean fromCalendar = call.getBoolean("fromCalendar", false);
        if (fromCalendar) { // not Alden's event: only its title and time may change
            values.remove(CalendarContract.Events.DESCRIPTION);
            values.remove(CalendarContract.Events.RRULE);
            values.remove(CalendarContract.Events.DURATION);
        }

        try {
            if (existingEventId != null && !existingEventId.isEmpty()) {
                try {
                    long parsedId = Long.parseLong(existingEventId);
                    JSObject at = eventState(existingEventId);
                    // Changing one day of a series, or someone else's meeting, would change it for all.
                    if (fromCalendar && (at.optBoolean("repeats") || at.optBoolean("invited"))) {
                        call.resolve(new JSObject().put("refused", true));
                        return;
                    }
                    String sentTitle = call.getString("sentTitle", "");
                    boolean another = !sentTitle.isEmpty() && !at.optBoolean("gone")
                            && !sentTitle.equals(at.optString("title").trim()) && call.getLong("sentStartMs", 0L) != at.optLong("startMs")
                            && !call.getString("sentDescription", "").equals(at.optString("description"));
                    if (at.optBoolean("gone") || another) { // deleted there, or the link is from another phone
                        call.resolve(new JSObject().put("gone", true));
                        return;
                    }
                    values.remove(CalendarContract.Events.CALENDAR_ID); // it stays where it is
                    Uri updateUri = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, parsedId);
                    int rows = cr.update(updateUri, values, null, null);
                    if (rows > 0) eventId = parsedId;
                } catch (NumberFormatException ignored) {
                }
                if (eventId <= 0L) {
                    call.reject("Could not update the calendar event");
                    return;
                }
            }

            if (eventId <= 0L) {
                eventId = findSame(cr, cal.id, title, startMs);
            }
            if (eventId <= 0L) {
                Uri inserted = cr.insert(CalendarContract.Events.CONTENT_URI, values);
                if (inserted != null && inserted.getLastPathSegment() != null) {
                    eventId = Long.parseLong(inserted.getLastPathSegment());
                }
            }

            if (eventId <= 0L) {
                call.reject("Could not save calendar event");
                return;
            }

            // Sync reminder (10 min before when notify is true)
            if (!fromCalendar) cr.delete(
                    CalendarContract.Reminders.CONTENT_URI,
                    CalendarContract.Reminders.EVENT_ID + " = ?",
                    new String[] { String.valueOf(eventId) });
            if (notify && !fromCalendar) {
                ContentValues rem = new ContentValues();
                rem.put(CalendarContract.Reminders.EVENT_ID, eventId);
                rem.put(CalendarContract.Reminders.MINUTES, 10);
                rem.put(CalendarContract.Reminders.METHOD, CalendarContract.Reminders.METHOD_ALERT);
                cr.insert(CalendarContract.Reminders.CONTENT_URI, rem);
            }

            JSObject ret = new JSObject();
            ret.put("eventId", String.valueOf(eventId));
            ret.put("calendarName", cal.name);
            syncAccounts(ctx);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Calendar sync failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void deleteEvent(PluginCall call) {
        if (!hasCalendarPermission()) {
            call.reject("Calendar permission not granted");
            return;
        }
        String eventIdStr = call.getString("eventId", "");
        if (eventIdStr == null || eventIdStr.isEmpty()) {
            call.resolve();
            return;
        }
        try {
            long eventId = Long.parseLong(eventIdStr);
            Uri deleteUri = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, eventId);
            getContext().getContentResolver().delete(deleteUri, null, null);
            JSObject ret = new JSObject();
            ret.put("deleted", true);
            syncAccounts(getContext());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to delete event: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openEvent(PluginCall call) {
        String eventIdStr = call.getString("eventId", "");
        if (eventIdStr == null || eventIdStr.isEmpty()) {
            call.reject("Missing eventId");
            return;
        }
        try {
            long eventId = Long.parseLong(eventIdStr);
            Uri uri = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, eventId);
            Intent intent = new Intent(Intent.ACTION_VIEW).setData(uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open event: " + e.getMessage());
        }
    }
}

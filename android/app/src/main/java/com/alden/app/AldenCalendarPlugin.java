package com.alden.app;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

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

    private CalInfo findWritableCalendar(Context ctx) {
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
    public void upsertEvent(PluginCall call) {
        if (!hasCalendarPermission()) {
            call.reject("Calendar permission not granted");
            return;
        }
        Context ctx = getContext();
        CalInfo cal = findWritableCalendar(ctx);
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
        values.put(CalendarContract.Events.DTEND, endMs);
        values.put(CalendarContract.Events.ALL_DAY, allDay ? 1 : 0);
        values.put(CalendarContract.Events.EVENT_TIMEZONE, allDay ? "UTC" : TimeZone.getDefault().getID());
        if (rrule != null && !rrule.isEmpty()) {
            values.put(CalendarContract.Events.RRULE, rrule);
        } else {
            values.putNull(CalendarContract.Events.RRULE);
        }

        ContentResolver cr = ctx.getContentResolver();
        long eventId = -1L;

        try {
            if (existingEventId != null && !existingEventId.isEmpty()) {
                try {
                    long parsedId = Long.parseLong(existingEventId);
                    Uri updateUri = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, parsedId);
                    int rows = cr.update(updateUri, values, null, null);
                    if (rows > 0) eventId = parsedId;
                } catch (Exception ignored) {
                }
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
            cr.delete(
                    CalendarContract.Reminders.CONTENT_URI,
                    CalendarContract.Reminders.EVENT_ID + " = ?",
                    new String[] { String.valueOf(eventId) });
            if (notify) {
                ContentValues rem = new ContentValues();
                rem.put(CalendarContract.Reminders.EVENT_ID, eventId);
                rem.put(CalendarContract.Reminders.MINUTES, 10);
                rem.put(CalendarContract.Reminders.METHOD, CalendarContract.Reminders.METHOD_ALERT);
                cr.insert(CalendarContract.Reminders.CONTENT_URI, rem);
            }

            JSObject ret = new JSObject();
            ret.put("eventId", String.valueOf(eventId));
            ret.put("calendarName", cal.name);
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

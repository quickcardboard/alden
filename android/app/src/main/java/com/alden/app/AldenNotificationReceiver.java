package com.alden.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONException;
import org.json.JSONObject;

/** The reminder alarm, the notification's buttons, and the phone restarting. See Reminders. */
public class AldenNotificationReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        try {
            if (Reminders.ACTION_DONE.equals(action)) {
                Reminders.done(context, new JSONObject(intent.getStringExtra(Reminders.EXTRA_ITEM)));
            } else if (Reminders.ACTION_SNOOZE.equals(action)) {
                Reminders.snooze(context, new JSONObject(intent.getStringExtra(Reminders.EXTRA_ITEM)));
            } else {
                Reminders.run(context);
            }
        } catch (JSONException ignored) {
        }
    }
}

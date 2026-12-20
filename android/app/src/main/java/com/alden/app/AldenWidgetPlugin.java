package com.alden.app;

import android.content.Context;
import android.content.SharedPreferences;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AldenWidget")
public class AldenWidgetPlugin extends Plugin {

    private static volatile String pendingAction = "";
    private static volatile String pendingMode = "auto";
    private static volatile String pendingEntryId = "";

    public static void setPendingLaunch(String action, String mode, String entryId) {
        pendingAction = action != null ? action : "";
        pendingMode = (mode != null && !mode.isEmpty()) ? mode : "auto";
        pendingEntryId = entryId != null ? entryId : "";
    }

    @PluginMethod
    public void syncWidgetData(PluginCall call) {
        String entriesJson = call.getString("entries", "[]");
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(
                AldenWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(AldenWidgetProvider.KEY_ENTRIES, entriesJson).apply();
        AldenWidgetProvider.refreshAllWidgets(ctx);
        call.resolve();
    }

    @PluginMethod
    public void consumePendingLaunch(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("action", pendingAction);
        ret.put("mode", pendingMode);
        ret.put("entryId", pendingEntryId);
        pendingAction = "";
        pendingMode = "auto";
        pendingEntryId = "";
        call.resolve(ret);
    }
}

package com.alden.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

public class AldenWidgetService extends RemoteViewsService {

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new AldenWidgetFactory(getApplicationContext());
    }

    static class AldenWidgetFactory implements RemoteViewsFactory {
        private final Context context;
        private final List<JSONObject> items = new ArrayList<>();

        AldenWidgetFactory(Context context) {
            this.context = context;
        }

        @Override
        public void onCreate() {
            loadItems();
        }

        @Override
        public void onDataSetChanged() {
            loadItems();
        }

        private void loadItems() {
            items.clear();
            SharedPreferences prefs = context.getSharedPreferences(
                    AldenWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
            String mode = prefs.getString(AldenWidgetProvider.KEY_MODE, "auto");
            String raw = prefs.getString(AldenWidgetProvider.KEY_ENTRIES, "[]");
            boolean allowDividers = "auto".equals(mode) || "todo".equals(mode);
            try {
                JSONArray arr = new JSONArray(raw);
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject obj = arr.optJSONObject(i);
                    if (obj == null) continue;
                    boolean isDivider = obj.optBoolean("isDivider", false) || "divider".equals(obj.optString("type", ""));
                    if (isDivider) {
                        if (!allowDividers || items.isEmpty()) continue;
                        JSONObject prev = items.get(items.size() - 1);
                        if (prev.optBoolean("isDivider", false) || "divider".equals(prev.optString("type", ""))) continue;
                        items.add(obj);
                        continue;
                    }
                    String type = obj.optString("type", "log");
                    if (!"auto".equals(mode) && !mode.equals(type)) continue;
                    items.add(obj);
                }
                while (!items.isEmpty()) {
                    JSONObject last = items.get(items.size() - 1);
                    if (last.optBoolean("isDivider", false) || "divider".equals(last.optString("type", ""))) {
                        items.remove(items.size() - 1);
                    } else {
                        break;
                    }
                }
            } catch (Exception ignored) {
            }
        }

        @Override
        public void onDestroy() {
            items.clear();
        }

        @Override
        public int getCount() {
            return items.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0 || position >= items.size()) return null;
            JSONObject obj = items.get(position);
            boolean isDivider = obj.optBoolean("isDivider", false) || "divider".equals(obj.optString("type", ""));
            if (isDivider) {
                return new RemoteViews(context.getPackageName(), R.layout.alden_widget_divider);
            }

            String id = obj.optString("id", "");
            String type = obj.optString("type", "log");
            String text = obj.optString("text", "");
            String time = obj.optString("time", "");
            boolean archived = obj.optBoolean("archived", false);
            boolean isFuture = obj.optBoolean("isFuture", false);
            boolean hasPhoto = obj.optBoolean("hasPhoto", false);
            String colorStr = obj.optString("color", "#4D7C6F");
            int parsedColor = ContextCompat.getColor(context, R.color.widget_accent);
            try {
                parsedColor = Color.parseColor(colorStr);
            } catch (Exception ignored) {
            }

            RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.alden_widget_item);
            String glyph = isFuture ? "◇" : ("todo".equals(type) ? (archived ? "✓" : "□") : "●");
            rv.setTextViewText(R.id.widget_item_glyph, glyph);
            rv.setTextColor(R.id.widget_item_glyph, parsedColor);
            rv.setTextViewText(R.id.widget_item_text, text);
            rv.setTextViewText(R.id.widget_item_time, time);
            rv.setTextColor(
                    R.id.widget_item_time,
                    isFuture ? parsedColor : ContextCompat.getColor(context, R.color.widget_muted));
            rv.setViewVisibility(R.id.widget_item_photo, hasPhoto ? View.VISIBLE : View.GONE);

            Intent fillIn = new Intent();
            fillIn.putExtra("alden_action", "edit");
            fillIn.putExtra("alden_entry_id", id);
            rv.setOnClickFillInIntent(R.id.widget_item_root, fillIn);
            return rv;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 2;
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

        @Override
        public boolean hasStableIds() {
            return false;
        }
    }
}

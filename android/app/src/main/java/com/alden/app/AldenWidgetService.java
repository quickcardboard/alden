package com.alden.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.util.TypedValue;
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
        private String fontScale = "md";
        private int accentColor = Color.parseColor("#4D7C6F");
        private final java.util.Set<String> expanded = new java.util.HashSet<>();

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
            fontScale = prefs.getString(AldenWidgetProvider.KEY_FONT_SCALE, "md");
            try {
                accentColor = Color.parseColor(prefs.getString(AldenWidgetProvider.KEY_ACCENT, "#4D7C6F"));
            } catch (Exception ignored) {
            }
            expanded.clear();
            for (String x : prefs.getString(AldenWidgetProvider.KEY_EXPANDED, "").split(",")) {
                if (!x.isEmpty()) expanded.add(x);
            }
            long now = System.currentTimeMillis();
            try {
                JSONArray arr = new JSONArray(raw);
                JSONArray finished = AldenWidgetProvider.finishDone(arr, prefs, now);
                if (finished != null) arr = finished;
                arr = AldenWidgetProvider.byDay(arr, now);
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject obj = arr.optJSONObject(i);
                    if (obj == null) continue;
                    boolean isDivider = obj.optBoolean("isDivider", false) || "divider".equals(obj.optString("type", ""));
                    if (isDivider) {
                        // A separator with nothing under it (other tab, or its
                        // rows were checked off) gives way to the next one.
                        if (!items.isEmpty() && AldenWidgetProvider.isDivider(items.get(items.size() - 1))) {
                            items.remove(items.size() - 1);
                        }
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

        private float textSp() {
            if ("sm".equals(fontScale)) return 14f;
            if ("lg".equals(fontScale)) return 17f;
            if ("xl".equals(fontScale)) return 19f;
            return 15.5f;
        }

        private float timeSp() {
            if ("sm".equals(fontScale)) return 11.5f;
            if ("lg".equals(fontScale)) return 13.5f;
            if ("xl".equals(fontScale)) return 15f;
            return 12.5f;
        }

        private float glyphDp() {
            if ("sm".equals(fontScale)) return 17f;
            if ("lg".equals(fontScale)) return 21f;
            if ("xl".equals(fontScale)) return 23f;
            return 19f;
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
                RemoteViews sep = new RemoteViews(context.getPackageName(), R.layout.alden_widget_divider);
                String label = obj.optString("label", "");
                sep.setTextViewText(R.id.widget_divider_label, label);
                sep.setViewVisibility(R.id.widget_divider_label, label.isEmpty() ? View.GONE : View.VISIBLE);
                sep.setTextColor(R.id.widget_divider_label, accentColor);
                sep.setTextViewTextSize(R.id.widget_divider_label, TypedValue.COMPLEX_UNIT_SP, timeSp() - 0.5f);
                return sep;
            }

            String id = obj.optString("id", "");
            String type = obj.optString("type", "log");
            String text = obj.optString("text", "");
            String full = obj.optString("full", text);
            boolean canExpand = full.length() > 34 || full.contains("\n") || !full.equals(text);
            boolean isExpanded = canExpand && expanded.contains(id);
            String time = obj.optString("time", "");
            boolean archived = obj.optBoolean("archived", false);
            boolean isFuture = obj.optBoolean("isFuture", false);
            boolean isOverdue = obj.optBoolean("isOverdue", false);
            boolean hasPhoto = obj.optBoolean("hasPhoto", false);
            String colorStr = obj.optString("color", "#4D7C6F");
            int parsedColor = ContextCompat.getColor(context, R.color.widget_accent);
            try {
                parsedColor = Color.parseColor(colorStr);
            } catch (Exception ignored) {
            }
            int overdueColor = Color.parseColor("#D9534F");

            RemoteViews rv = new RemoteViews(context.getPackageName(),
                    isExpanded ? R.layout.alden_widget_item_expanded : R.layout.alden_widget_item);
            boolean justDone = archived && "todo".equals(type);
            // Drawn shapes, not text symbols, so they match the app's check boxes:
            // ring = open, dashed ring = upcoming, filled ring with a tick = done.
            rv.setImageViewResource(R.id.widget_item_glyph, justDone ? R.drawable.ic_widget_done
                    : !"todo".equals(type) ? R.drawable.ic_widget_dot
                    : isFuture ? R.drawable.ic_widget_todo_future : R.drawable.ic_widget_todo);
            rv.setInt(R.id.widget_item_glyph, "setColorFilter", justDone ? accentColor : (isOverdue ? overdueColor : parsedColor));
            rv.setContentDescription(R.id.widget_item_glyph, !"todo".equals(type) ? null : (justDone ? "Mark as not done" : "Mark as done"));
            int side = Math.round((34f - glyphDp()) / 2f * context.getResources().getDisplayMetrics().density);
            rv.setViewPadding(R.id.widget_item_glyph, side, 0, side, 0);

            CharSequence shown = isExpanded ? full : text;
            if (justDone) {
                android.text.SpannableString struck = new android.text.SpannableString(shown);
                struck.setSpan(new android.text.style.StrikethroughSpan(), 0, struck.length(), 0);
                shown = struck;
            }
            rv.setTextViewText(R.id.widget_item_text, shown);
            rv.setTextColor(R.id.widget_item_text, ContextCompat.getColor(context, justDone ? R.color.widget_muted : R.color.widget_fg));
            rv.setTextViewTextSize(R.id.widget_item_text, TypedValue.COMPLEX_UNIT_SP, textSp());

            rv.setTextViewText(R.id.widget_item_time, time);
            rv.setTextColor(
                    R.id.widget_item_time,
                    isOverdue ? overdueColor : (isFuture ? parsedColor : ContextCompat.getColor(context, R.color.widget_muted)));
            rv.setTextViewTextSize(R.id.widget_item_time, TypedValue.COMPLEX_UNIT_SP, timeSp());
            rv.setInt(R.id.widget_item_root, "setBackgroundResource", isOverdue && !justDone ? R.drawable.alden_widget_overdue_bg : 0);
            rv.setViewVisibility(R.id.widget_item_photo, hasPhoto ? View.VISIBLE : View.GONE);

            boolean connectTop = shouldConnect(position - 1, obj);
            boolean connectBottom = shouldConnect(position + 1, obj);
            rv.setViewVisibility(R.id.widget_rail_top, connectTop ? View.VISIBLE : View.INVISIBLE);
            rv.setViewVisibility(R.id.widget_rail_bottom, connectBottom ? View.VISIBLE : View.INVISIBLE);

            Intent editFillIn = new Intent();
            editFillIn.putExtra("alden_action", "tap");
            editFillIn.putExtra("alden_entry_id", id);
            editFillIn.putExtra("alden_can_expand", canExpand);
            rv.setOnClickFillInIntent(R.id.widget_item_root, editFillIn);
            rv.setOnClickFillInIntent(R.id.widget_item_text, editFillIn);

            if ("todo".equals(type)) {
                Intent toggleFillIn = new Intent();
                toggleFillIn.putExtra("alden_action", "toggle_todo");
                toggleFillIn.putExtra("alden_entry_id", id);
                rv.setOnClickFillInIntent(R.id.widget_item_glyph, toggleFillIn);
            } else {
                rv.setOnClickFillInIntent(R.id.widget_item_glyph, editFillIn);
            }
            return rv;
        }

        private boolean shouldConnect(int neighborPos, JSONObject current) {
            if (neighborPos < 0 || neighborPos >= items.size() || current == null) return false;
            JSONObject nb = items.get(neighborPos);
            if (nb == null) return false;
            boolean nbDiv = nb.optBoolean("isDivider", false) || "divider".equals(nb.optString("type", ""));
            if (nbDiv) return false;
            boolean curFut = current.optBoolean("isFuture", false);
            boolean nbFut = nb.optBoolean("isFuture", false);
            if (curFut != nbFut) return false;
            boolean curOverdue = current.optBoolean("isOverdue", false);
            boolean nbOverdue = nb.optBoolean("isOverdue", false);
            if (curOverdue != nbOverdue) return false;
            String curDay = current.optString("dayKey", "");
            String nbDay = nb.optString("dayKey", "");
            if ("undated".equals(curDay) || "undated".equals(nbDay)) {
                return curDay.equals(nbDay);
            }
            if (!curDay.isEmpty() && !nbDay.isEmpty()) {
                return curDay.equals(nbDay);
            }
            return true;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 3;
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

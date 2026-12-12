package io.github.dyrty11.raspisanie;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;

public class ScheduleWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) render(context, manager, id);
        scheduleNext(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        render(context, manager, id);
    }

    static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (int id : manager.getAppWidgetIds(new ComponentName(context, ScheduleWidget.class))) {
            render(context, manager, id);
        }
        scheduleNext(context);
    }

    private static void render(Context context, AppWidgetManager manager, int id) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget);
        Calendar now = Calendar.getInstance();
        int minute = Schedule.nowMinutes(now);
        Schedule.Pick pick = Schedule.pick(Schedule.load(context), now);

        views.setTextViewText(R.id.title, Schedule.title(pick));
        views.removeAllViews(R.id.list);
        views.setViewVisibility(R.id.empty, pick == null ? android.view.View.VISIBLE : android.view.View.GONE);

        if (pick != null) {
            // сколько строк влезает по высоте виджета
            Bundle options = manager.getAppWidgetOptions(id);
            int height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 200);
            int limit = Math.max(1, Math.min(9, (height - 50) / 32));
            int first = 0;
            if (pick.shift == 0) {
                // начинаем с ближайшего урока, но не оставляем пустоту внизу
                int upcoming = 0;
                for (int i = 0; i < pick.lessons.length(); i++) {
                    if (Schedule.minutes(pick.lessons.optJSONArray(i).optString(1)) > minute) {
                        upcoming = i;
                        break;
                    }
                }
                first = Math.max(0, Math.min(pick.lessons.length() - limit, upcoming));
            }
            for (int i = first; i < Math.min(pick.lessons.length(), first + limit); i++) {
                JSONArray lesson = pick.lessons.optJSONArray(i);
                if (lesson == null) continue;
                int start = Schedule.minutes(lesson.optString(0));
                int end = Schedule.minutes(lesson.optString(1));
                boolean past = pick.shift == 0 && end <= minute;
                boolean live = pick.shift == 0 && start <= minute && minute < end;
                int color = Color.parseColor(lesson.optString(4, "#8b5cf6"));

                RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.widget_row);
                row.setTextViewText(R.id.time, lesson.optString(0) + "\n" + lesson.optString(1));
                row.setTextViewText(R.id.name, lesson.optString(2));
                row.setTextViewText(R.id.room, lesson.optString(3));
                row.setInt(R.id.bar, "setBackgroundColor", past ? (color & 0x00FFFFFF) | 0x59000000 : color);
                row.setInt(R.id.row, "setBackgroundColor", live ? (color & 0x00FFFFFF) | 0x33000000 : Color.TRANSPARENT);
                if (past) {
                    row.setTextColor(R.id.time, context.getResources().getColor(R.color.w_muted, null));
                    row.setTextColor(R.id.name, context.getResources().getColor(R.color.w_muted, null));
                }
                views.addView(R.id.list, row);
            }
        }

        Intent open = new Intent(context, MainActivity.class);
        views.setOnClickPendingIntent(R.id.root,
                PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        manager.updateAppWidget(id, views);
    }

    /** Обновиться на ближайшей границе урока (система может чуть сдвинуть время). */
    private static void scheduleNext(Context context) {
        Calendar now = Calendar.getInstance();
        int minute = Schedule.nowMinutes(now);
        int next = 24 * 60 + 1;
        Schedule.Pick pick = Schedule.pick(Schedule.load(context), now);
        if (pick != null && pick.shift == 0) {
            for (int i = 0; i < pick.lessons.length(); i++) {
                JSONArray lesson = pick.lessons.optJSONArray(i);
                if (lesson == null) continue;
                for (int part = 0; part < 2; part++) {
                    int m = Schedule.minutes(lesson.optString(part));
                    if (m > minute && m < next) next = m;
                }
            }
        }
        Calendar at = (Calendar) now.clone();
        at.set(Calendar.HOUR_OF_DAY, 0);
        at.set(Calendar.MINUTE, 0);
        at.set(Calendar.SECOND, 5);
        at.add(Calendar.MINUTE, next);

        Intent intent = new Intent(context, ScheduleWidget.class).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
        int[] ids = AppWidgetManager.getInstance(context).getAppWidgetIds(new ComponentName(context, ScheduleWidget.class));
        intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
        PendingIntent pending = PendingIntent.getBroadcast(context, 1, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms != null) alarms.set(AlarmManager.RTC, at.getTimeInMillis(), pending);
    }
}

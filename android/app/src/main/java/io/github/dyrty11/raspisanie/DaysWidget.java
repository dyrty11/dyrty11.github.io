package io.github.dyrty11.raspisanie;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;

/** Второй виджет: часы, блок «сейчас/дальше» и список дней, который прокручивается пальцем. */
public class DaysWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_days);
            Intent service = new Intent(context, DaysService.class).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
            service.setData(Uri.parse(service.toUri(Intent.URI_INTENT_SCHEME)));
            views.setRemoteAdapter(R.id.stack, service);
            views.setEmptyView(R.id.stack, R.id.empty);
            views.setTextViewText(R.id.empty, "Откройте приложение и добавьте расписание");
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            PendingIntent open = PendingIntent.getActivity(context, 2, new Intent(context, MainActivity.class), flags);
            views.setPendingIntentTemplate(R.id.stack, open);
            views.setOnClickPendingIntent(R.id.hero, PendingIntent.getActivity(context, 3, new Intent(context, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
            try {
                fillHero(context, views);
            } catch (Exception ignored) {
                views.setViewVisibility(R.id.hero, android.view.View.GONE);
            }
            manager.updateAppWidget(id, views);
        }
        ScheduleWidget.scheduleNext(context);
    }

    /** Данные расписания изменились: карточки списка перечитываются. */
    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, DaysWidget.class));
        if (ids.length > 0) manager.notifyAppWidgetViewDataChanged(ids, R.id.stack);
        tick(context);
    }

    /** Раз в минуту обновляется только главный блок: список при этом не сбрасывает прокрутку. */
    static void tick(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, DaysWidget.class));
        if (ids.length == 0) return;
        try {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_days);
            fillHero(context, views);
            manager.partiallyUpdateAppWidget(ids, views);
        } catch (Exception ignored) {
            // блок обновится при следующем запуске
        }
    }

    private static void fillHero(Context context, RemoteViews views) throws Exception {
        Calendar now = Calendar.getInstance();
        JSONObject data = Schedule.load(context);
        Schedule.Pick pick = Schedule.pick(data, now);
        int minute = Schedule.nowMinutes(now);
        int index = -1;
        if (pick != null) {
            for (int i = 0; i < pick.lessons.length() && index < 0; i++) {
                JSONArray l = pick.lessons.optJSONArray(i);
                if (l == null) continue;
                if (pick.shift != 0 || minute < Schedule.minutes(l.optString(1))) index = i;
            }
        }
        if (index < 0) {
            views.setViewVisibility(R.id.hero, android.view.View.GONE);
            return;
        }
        JSONArray l = pick.lessons.getJSONArray(index);
        int start = Schedule.minutes(l.optString(0)), end = Schedule.minutes(l.optString(1));
        boolean live = pick.shift == 0 && start <= minute && minute < end;
        Calendar date = (Calendar) now.clone();
        date.add(Calendar.DAY_OF_YEAR, pick.shift);
        views.setViewVisibility(R.id.hero, android.view.View.VISIBLE);
        views.setTextColor(R.id.hbar, Color.parseColor(l.optString(4, "#8b5cf6")));
        String label = live ? "СЕЙЧАС" : pick.shift == 0 ? "ДАЛЬШЕ" : pick.shift == 1 ? "ЗАВТРА · ПЕРВЫЙ УРОК"
                : Schedule.DAYS[pick.day].toUpperCase() + " · ПЕРВЫЙ УРОК";
        views.setTextViewText(R.id.hero_label, label + " · УРОК " + (index + 1) + " ИЗ " + pick.lessons.length());
        views.setTextViewText(R.id.hero_name, l.optString(2));
        String meta = l.optString(0) + "–" + l.optString(1);
        if (!l.optString(3).isEmpty()) meta += " · каб. " + l.optString(3);
        if (l.optBoolean(6, false)) meta += " · замена";
        views.setTextViewText(R.id.hero_meta, meta);
        views.setTextViewText(R.id.hero_time, live ? "ещё " + ScheduleWidget.span(end - minute) : pick.shift == 0 ? "через " + ScheduleWidget.span(start - minute) : "");
        StringBuilder more = new StringBuilder();
        if (!l.optString(5).isEmpty()) more.append(l.optString(5));
        String hw = Schedule.homework(data, date, l.optString(0));
        if (!hw.isEmpty()) more.append(more.length() > 0 ? "\n" : "").append("Задано: ").append(hw);
        views.setViewVisibility(R.id.hero_hw, more.length() == 0 ? android.view.View.GONE : android.view.View.VISIBLE);
        views.setTextViewText(R.id.hero_hw, more.toString());
        views.setViewVisibility(R.id.hero_progress, live ? android.view.View.VISIBLE : android.view.View.GONE);
        if (live) views.setProgressBar(R.id.hero_progress, 100, Math.max(0, Math.min(100, (minute - start) * 100 / Math.max(1, end - start))), false);
    }
}

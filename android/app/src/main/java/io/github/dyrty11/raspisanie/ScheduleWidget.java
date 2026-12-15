package io.github.dyrty11.raspisanie;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;

public class ScheduleWidget extends AppWidgetProvider {
    private static final String ACTION_DAY = "io.github.dyrty11.raspisanie.DAY";
    private static final String ACTION_STEP = "io.github.dyrty11.raspisanie.STEP";
    private static final String EXTRA = "value";
    private static final int[] CHIPS = {R.id.d0, R.id.d1, R.id.d2, R.id.d3, R.id.d4, R.id.d5};

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) render(context, manager, id);
        scheduleNext(context);
        UpdateJob.ensure(context);
        Sync.pullAsync(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        render(context, manager, id);
    }

    /** Касания внутри виджета: выбор дня и стрелки ‹ ›. Обновление происходит на месте, приложение не открывается. */
    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        Calendar now = Calendar.getInstance();
        if (ACTION_DAY.equals(action)) {
            Schedule.setSelectedDay(context, now, intent.getIntExtra(EXTRA, -1));
            refreshAll(context);
        } else if (ACTION_STEP.equals(action)) {
            step(context, now, intent.getIntExtra(EXTRA, 1));
            refreshAll(context);
        } else {
            super.onReceive(context, intent);
        }
    }

    /** Перейти к ближайшему дню с уроками вперёд или назад. */
    private static void step(Context context, Calendar now, int direction) {
        JSONObject data = Schedule.load(context);
        int current = Schedule.selectedDay(context, now);
        if (current < 0) {
            Schedule.Pick pick = Schedule.pick(data, now);
            current = pick == null ? Schedule.dayIndex(now) : pick.day;
        }
        for (int i = 1; i <= 7; i++) {
            int day = ((current + direction * i) % 7 + 7) % 7;
            if (day <= 5 && Schedule.hasLessons(data, day)) {
                Schedule.setSelectedDay(context, now, day);
                return;
            }
        }
    }

    static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (int id : manager.getAppWidgetIds(new ComponentName(context, ScheduleWidget.class))) {
            render(context, manager, id);
        }
        scheduleNext(context);
    }

    private static PendingIntent tap(Context context, String action, int value) {
        Intent intent = new Intent(context, ScheduleWidget.class).setAction(action).putExtra(EXTRA, value);
        // адрес нужен, чтобы система отличала кнопки друг от друга
        intent.setData(Uri.parse("raspisanie://widget/" + action.substring(action.lastIndexOf('.') + 1) + "/" + value));
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void render(Context context, AppWidgetManager manager, int id) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget);
        Calendar now = Calendar.getInstance();
        int minute = Schedule.nowMinutes(now);
        JSONObject data = Schedule.load(context);
        int chosen = Schedule.selectedDay(context, now);
        Schedule.Pick pick = chosen >= 0 ? Schedule.pickFixed(data, now, chosen) : Schedule.pick(data, now);

        views.setTextViewText(R.id.title, Schedule.title(pick));
        views.removeAllViews(R.id.list);
        int muted = context.getResources().getColor(R.color.w_muted, null);
        int ink = context.getResources().getColor(R.color.w_ink, null);

        // полоса дней: касание выбирает день, у выбранного стеклянная подложка
        for (int i = 0; i < CHIPS.length; i++) {
            boolean selected = pick != null && pick.day == i;
            views.setInt(CHIPS[i], "setBackgroundResource", selected ? R.drawable.chip_on : R.drawable.chip_off);
            views.setTextColor(CHIPS[i], selected ? Color.WHITE : Schedule.hasLessons(data, i) ? ink : muted);
            views.setOnClickPendingIntent(CHIPS[i], tap(context, ACTION_DAY, i));
        }
        views.setOnClickPendingIntent(R.id.prev, tap(context, ACTION_STEP, -1));
        views.setOnClickPendingIntent(R.id.next, tap(context, ACTION_STEP, 1));
        views.setOnClickPendingIntent(R.id.title, tap(context, ACTION_DAY, -1));

        boolean empty = pick == null || pick.lessons.length() == 0;
        views.setViewVisibility(R.id.empty, empty ? android.view.View.VISIBLE : android.view.View.GONE);
        String note = pick == null ? "" : Schedule.note(data, pick.day);
        views.setTextViewText(R.id.empty, pick == null ? "Откройте приложение и добавьте расписание"
                : "В этот день уроков нет" + (note.isEmpty() ? "" : " · " + note));

        String status = empty ? "" : statusLine(pick, minute);
        if (!empty && !note.isEmpty()) status = "Замена: " + note + (status.isEmpty() ? "" : "\n" + status);
        views.setViewVisibility(R.id.status, status.isEmpty() ? android.view.View.GONE : android.view.View.VISIBLE);
        views.setTextViewText(R.id.status, status);

        if (!empty) {
            // сколько строк влезает по высоте виджета
            Bundle options = manager.getAppWidgetOptions(id);
            int height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 200);
            int limit = Math.max(1, Math.min(9, (height - 130) / 34));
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
                String room = lesson.optString(3);
                String teacher = lesson.optString(5);
                if (!teacher.isEmpty()) room = (room.isEmpty() ? "" : room + " · ") + teacher;
                if (lesson.optBoolean(6, false)) room = (room.isEmpty() ? "" : room + " · ") + "замена";
                if (live) room = (room.isEmpty() ? "" : room + " · ") + "ещё " + span(end - minute);
                else if (pick.shift == 0 && !past) room = (room.isEmpty() ? "" : room + " · ") + "через " + span(start - minute);
                row.setTextViewText(R.id.room, room);
                row.setInt(R.id.bar, "setBackgroundColor", past ? (color & 0x00FFFFFF) | 0x59000000 : color);
                row.setInt(R.id.row, "setBackgroundResource", live ? R.drawable.row_live : R.drawable.row_bg);
                if (past) {
                    row.setTextColor(R.id.time, muted);
                    row.setTextColor(R.id.name, muted);
                }
                views.addView(R.id.list, row);
            }
        }

        Intent open = new Intent(context, MainActivity.class);
        views.setOnClickPendingIntent(R.id.root,
                PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        manager.updateAppWidget(id, views);
    }

    private static String span(int minutes) {
        if (minutes < 60) return minutes + " мин";
        return (minutes / 60) + " ч" + (minutes % 60 == 0 ? "" : " " + (minutes % 60) + " мин");
    }

    private static String word(int n) {
        int a = n % 10, b = n % 100;
        return a == 1 && b != 11 ? "урок" : a >= 2 && a <= 4 && (b < 12 || b > 14) ? "урока" : "уроков";
    }

    /** Строка под днями: что идёт, что дальше и когда конец, либо итог дня. */
    private static String statusLine(Schedule.Pick pick, int minute) {
        int count = pick.lessons.length();
        JSONArray first = pick.lessons.optJSONArray(0);
        JSONArray last = pick.lessons.optJSONArray(count - 1);
        if (first == null || last == null) return "";
        int begin = Schedule.minutes(first.optString(0));
        int finish = Schedule.minutes(last.optString(1));
        String summary = count + " " + word(count) + " · " + first.optString(0) + "–" + last.optString(1) + " · в школе " + span(finish - begin);
        if (pick.shift != 0) return summary;
        if (minute >= finish) return "Уроки закончились · " + summary;
        if (minute < begin) return "Первый урок в " + first.optString(0) + ", через " + span(begin - minute) + " · " + count + " " + word(count);
        String now = "", next = "";
        for (int i = 0; i < count; i++) {
            JSONArray l = pick.lessons.optJSONArray(i);
            if (l == null) continue;
            int s = Schedule.minutes(l.optString(0)), e = Schedule.minutes(l.optString(1));
            if (s <= minute && minute < e) now = "Сейчас " + l.optString(2) + ", ещё " + span(e - minute);
            else if (s > minute && next.isEmpty()) next = "дальше " + l.optString(2) + " в " + l.optString(0);
        }
        String line = now.isEmpty() ? "Перемена" : now;
        if (!next.isEmpty()) line += " · " + next;
        return line + " · конец в " + last.optString(1);
    }

    /** Обновиться на ближайшей границе урока (система может чуть сдвинуть время). */
    private static void scheduleNext(Context context) {
        Calendar now = Calendar.getInstance();
        int minute = Schedule.nowMinutes(now);
        int next = 24 * 60 + 1;
        JSONObject data = Schedule.load(context);
        int chosen = Schedule.selectedDay(context, now);
        Schedule.Pick pick = chosen >= 0 ? Schedule.pickFixed(data, now, chosen) : Schedule.pick(data, now);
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

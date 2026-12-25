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
    private static final String ACTION_TICK = "io.github.dyrty11.raspisanie.TICK";
    private static final String ACTION_OPEN = "io.github.dyrty11.raspisanie.OPEN";
    private static final String EXTRA = "value";
    private static final int[] SLOT = {R.id.f0, R.id.f1, R.id.f2, R.id.f3, R.id.f4, R.id.f5};
    private static final int[] DOT = {R.id.b0, R.id.b1, R.id.b2, R.id.b3, R.id.b4, R.id.b5};
    private static final int[] TIME = {R.id.t0, R.id.t1, R.id.t2, R.id.t3, R.id.t4, R.id.t5};
    private static final int[] NAME = {R.id.n0, R.id.n1, R.id.n2, R.id.n3, R.id.n4, R.id.n5};
    private static final int[] ROOM = {R.id.r0, R.id.r1, R.id.r2, R.id.r3, R.id.r4, R.id.r5};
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

    /** Касания внутри виджета: выбор дня, стрелки ‹ ›, выбор урока. Обновление на месте, приложение не открывается. */
    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        Calendar now = Calendar.getInstance();
        if (ACTION_OPEN.equals(action)) {
            // касание урока показывает его подробности в верхнем блоке, повторное касание возвращает обычный вид
            int value = intent.getIntExtra(EXTRA, -1);
            setOpen(context, now, openLesson(context, now) == value ? -1 : value);
            redraw(context);
        } else if (ACTION_DAY.equals(action)) {
            setOpen(context, now, -1);
            Schedule.setSelectedDay(context, now, intent.getIntExtra(EXTRA, -1));
            redraw(context);
        } else if (ACTION_STEP.equals(action)) {
            setOpen(context, now, -1);
            step(context, now, intent.getIntExtra(EXTRA, 1));
            redraw(context);
        } else if (ACTION_TICK.equals(action) || Intent.ACTION_TIME_CHANGED.equals(action) || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || Intent.ACTION_DATE_CHANGED.equals(action)) {
            // будильник на границе минуты или урока, либо сменилось время: перерисовать
            if (ACTION_TICK.equals(action)) redraw(context);
            else refreshAll(context);
        } else {
            super.onReceive(context, intent);
        }
    }

    /** Какой урок выбран: день * 100 + номер, или -1. Сбрасывается на следующий день. */
    private static int openLesson(Context context, Calendar now) {
        android.content.SharedPreferences p = context.getSharedPreferences("widget", Context.MODE_PRIVATE);
        return p.getInt("ostamp", 0) == now.get(Calendar.YEAR) * 1000 + now.get(Calendar.DAY_OF_YEAR) ? p.getInt("open", -1) : -1;
    }

    private static void setOpen(Context context, Calendar now, int value) {
        context.getSharedPreferences("widget", Context.MODE_PRIVATE).edit()
                .putInt("open", value).putInt("ostamp", now.get(Calendar.YEAR) * 1000 + now.get(Calendar.DAY_OF_YEAR)).apply();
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

    /** Данные или дата изменились: перерисовать оба виджета (виджет-стопка перечитывает карточки). */
    static void refreshAll(Context context) {
        redraw(context);
        DaysWidget.refresh(context);
    }

    /** Только этот виджет: касания и минутный будильник (стопка при этом не сбрасывается). */
    private static void redraw(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (int id : manager.getAppWidgetIds(new ComponentName(context, ScheduleWidget.class))) {
            render(context, manager, id);
        }
        DaysWidget.tick(context);
        scheduleNext(context);
    }

    private static PendingIntent tap(Context context, String action, int value) {
        Intent intent = new Intent(context, ScheduleWidget.class).setAction(action).putExtra(EXTRA, value);
        // адрес нужен, чтобы система отличала кнопки друг от друга
        intent.setData(Uri.parse("raspisanie://widget/" + action.substring(action.lastIndexOf('.') + 1) + "/" + value));
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static boolean dayOver(JSONObject data, Calendar now) {
        int day = Schedule.dayIndex(now);
        JSONArray list = data.optJSONArray(String.valueOf(day));
        if (list == null || list.length() == 0) return false;
        JSONArray last = list.optJSONArray(list.length() - 1);
        return last != null && Schedule.minutes(last.optString(1)) <= Schedule.nowMinutes(now);
    }

    private static void render(Context context, AppWidgetManager manager, int id) {
        // маленький виджет (2x2, узкий или низкий): только главный блок, без полосы дней и списка
        Bundle size = manager.getAppWidgetOptions(id);
        boolean compact = size.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 300) < 180 || size.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 300) < 170;
        RemoteViews views = new RemoteViews(context.getPackageName(), compact ? R.layout.widget_small : R.layout.widget);
        Calendar now = Calendar.getInstance();
        int minute = Schedule.nowMinutes(now);
        JSONObject data = Schedule.load(context);
        int chosen = Schedule.selectedDay(context, now);
        // сегодняшние уроки закончились: ручной выбор сегодняшнего дня снимается, показывается ближайший день
        if (chosen >= 0 && chosen == Schedule.dayIndex(now) && dayOver(data, now)) {
            Schedule.setSelectedDay(context, now, -1);
            setOpen(context, now, -1);
            chosen = -1;
        }
        Schedule.Pick pick = chosen >= 0 ? Schedule.pickFixed(data, now, chosen) : Schedule.pick(data, now);

        views.setTextViewText(R.id.title, Schedule.title(pick));
        if (!compact) {
            for (int slot : SLOT) views.setViewVisibility(slot, android.view.View.GONE);
            views.setViewVisibility(R.id.more, android.view.View.GONE);
        }
        int muted = context.getResources().getColor(R.color.w_muted, null);
        int ink = context.getResources().getColor(R.color.w_ink, null);

        // полоса дней: касание выбирает день
        for (int i = 0; i < CHIPS.length && !compact; i++) {
            boolean selected = pick != null && pick.day == i;
            views.setInt(CHIPS[i], "setBackgroundResource", selected ? R.drawable.chip_on : R.drawable.chip_off);
            views.setTextColor(CHIPS[i], selected ? Color.BLACK : Schedule.hasLessons(data, i) ? ink : muted);
            views.setOnClickPendingIntent(CHIPS[i], tap(context, ACTION_DAY, i));
        }
        if (!compact) {
            views.setOnClickPendingIntent(R.id.prev, tap(context, ACTION_STEP, -1));
            views.setOnClickPendingIntent(R.id.next, tap(context, ACTION_STEP, 1));
            views.setOnClickPendingIntent(R.id.title, tap(context, ACTION_DAY, -1));
        }

        boolean empty = pick == null || pick.lessons.length() == 0;
        views.setViewVisibility(R.id.empty, empty ? android.view.View.VISIBLE : android.view.View.GONE);
        String note = pick == null ? "" : Schedule.note(data, pick.day);
        views.setTextViewText(R.id.empty, pick == null ? "Откройте приложение и добавьте расписание"
                : "В этот день уроков нет" + (note.isEmpty() ? "" : " · " + note));

        String status = !empty && !note.isEmpty() ? "Замена: " + note : "";
        if (!compact) {
            views.setViewVisibility(R.id.status, status.isEmpty() ? android.view.View.GONE : android.view.View.VISIBLE);
            views.setTextViewText(R.id.status, status);
        }

        views.setViewVisibility(R.id.hero, android.view.View.GONE);
        if (!empty) {
            int total = pick.lessons.length();
            // что показывает главный блок по умолчанию: идущий урок, иначе ближайший; у другого дня первый
            int autoIndex = -1;
            for (int i = 0; i < total && autoIndex < 0; i++) {
                JSONArray l = pick.lessons.optJSONArray(i);
                if (l == null) continue;
                int e0 = Schedule.minutes(l.optString(1));
                if (pick.shift == 0 && minute < e0) autoIndex = i;
                else if (pick.shift != 0) autoIndex = 0;
            }
            int open = openLesson(context, now);
            int picked = open >= 0 && open / 100 == pick.day ? open % 100 : -1;
            if (picked >= total) picked = -1;
            int heroIndex = picked >= 0 ? picked : autoIndex;

            Calendar heroDate = (Calendar) now.clone();
            heroDate.add(Calendar.DAY_OF_YEAR, pick.shift);
            if (heroIndex >= 0) {
                JSONArray l = pick.lessons.optJSONArray(heroIndex);
                int s0 = Schedule.minutes(l.optString(0)), e0 = Schedule.minutes(l.optString(1));
                boolean live = pick.shift == 0 && s0 <= minute && minute < e0;
                boolean over = pick.shift == 0 && e0 <= minute;
                int color = Color.parseColor(l.optString(4, "#8b5cf6"));
                views.setViewVisibility(R.id.hero, android.view.View.VISIBLE);
                views.setTextColor(R.id.hbar, color);
                views.setTextViewText(R.id.hero_label, picked >= 0 ? "УРОК " + (heroIndex + 1) + " ИЗ " + total
                        : live ? "СЕЙЧАС" : pick.shift == 0 ? "ДАЛЬШЕ" : "ПЕРВЫЙ УРОК");
                views.setTextViewText(R.id.hero_name, l.optString(2));
                String meta = l.optString(0) + "–" + l.optString(1);
                if (!l.optString(3).isEmpty()) meta += " · каб. " + l.optString(3);
                if (l.optBoolean(6, false)) meta += " · замена";
                views.setTextViewText(R.id.hero_meta, meta);
                views.setTextViewText(R.id.hero_time, live ? "ещё " + span(e0 - minute) : over ? "закончился" : pick.shift == 0 ? "через " + span(s0 - minute) : "");

                StringBuilder more = new StringBuilder();
                if (!l.optString(5).isEmpty()) more.append(l.optString(5));
                String hw = Schedule.homework(data, heroDate, l.optString(0));
                if (!hw.isEmpty()) more.append(more.length() > 0 ? "\n" : "").append("Задано: ").append(hw);
                if (picked >= 0) {
                    JSONArray following = heroIndex + 1 < total ? pick.lessons.optJSONArray(heroIndex + 1) : null;
                    if (following != null) {
                        int gap = Schedule.minutes(following.optString(0)) - e0;
                        more.append(more.length() > 0 ? "\n" : "").append("Дальше: ").append(following.optString(2)).append(" в ").append(following.optString(0));
                        more.append(gap >= 40 ? " (окно " + span(gap) + ")" : gap > 0 ? " (перемена " + gap + " мин)" : "");
                    } else {
                        more.append(more.length() > 0 ? "\n" : "").append("Последний урок дня");
                    }
                }
                views.setViewVisibility(R.id.hero_hw, more.length() == 0 ? android.view.View.GONE : android.view.View.VISIBLE);
                views.setTextViewText(R.id.hero_hw, more.toString());
                views.setViewVisibility(R.id.hero_progress, live ? android.view.View.VISIBLE : android.view.View.GONE);
                if (live) views.setProgressBar(R.id.hero_progress, 100, Math.max(0, Math.min(100, (minute - s0) * 100 / Math.max(1, e0 - s0))), false);
                // касание блока возвращает обычный вид
                views.setOnClickPendingIntent(R.id.hero, tap(context, ACTION_OPEN, pick.day * 100 + heroIndex));
            }

            // список: всё, что осталось, кроме блока по умолчанию; прошедшие уроки не занимают место, пока есть будущие
            if (!compact) {
            java.util.ArrayList<Integer> rest = new java.util.ArrayList<>();
            for (int i = 0; i < total; i++) {
                JSONArray l = pick.lessons.optJSONArray(i);
                if (l == null || i == autoIndex && picked < 0) continue;
                if (pick.shift == 0 && i != picked && Schedule.minutes(l.optString(1)) <= minute) continue;
                rest.add(i);
            }
            if (rest.isEmpty() && heroIndex < 0) {
                for (int i = 0; i < total; i++) rest.add(i);
            }
            // сколько строк влезает по высоте виджета; то, что не влезло, сворачивается в строку «ещё N»
            Bundle options = manager.getAppWidgetOptions(id);
            int height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 200);
            int room = height - 240;
            int limit = Math.max(0, Math.min(SLOT.length, room / 46));
            if (rest.size() > limit) limit = Math.max(0, Math.min(SLOT.length, (room - 22) / 46));
            int shown = Math.min(rest.size(), limit);
            for (int n = 0; n < shown; n++) {
                int i = rest.get(n);
                JSONArray lesson = pick.lessons.optJSONArray(i);
                int color = Color.parseColor(lesson.optString(4, "#8b5cf6"));
                int end = Schedule.minutes(lesson.optString(1));
                boolean past = pick.shift == 0 && end <= minute;
                int dim = (color & 0x00FFFFFF) | 0x59000000;
                views.setViewVisibility(SLOT[n], android.view.View.VISIBLE);
                views.setTextViewText(TIME[n], lesson.optString(0));
                views.setTextViewText(NAME[n], lesson.optString(2));
                views.setTextViewText(ROOM[n], lesson.optString(3));
                views.setTextColor(DOT[n], past ? dim : color);
                views.setTextColor(NAME[n], past ? muted : ink);
                views.setInt(SLOT[n], "setBackgroundResource", i == picked ? R.drawable.row_live : 0);
                views.setOnClickPendingIntent(SLOT[n], tap(context, ACTION_OPEN, pick.day * 100 + i));
            }
            if (rest.size() > shown) {
                int left = rest.size() - shown;
                views.setViewVisibility(R.id.more, android.view.View.VISIBLE);
                views.setTextViewText(R.id.more, "ещё " + left + " " + (left % 10 == 1 && left % 100 != 11 ? "урок" : left % 10 >= 2 && left % 10 <= 4 && (left % 100 < 12 || left % 100 > 14) ? "урока" : "уроков") + " · нажмите, чтобы открыть");
                views.setOnClickPendingIntent(R.id.more, PendingIntent.getActivity(context, 0, new Intent(context, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
            }
            }
        }

        views.setOnClickPendingIntent(R.id.root,
                PendingIntent.getActivity(context, 0, new Intent(context, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        manager.updateAppWidget(id, views);
    }

    static String span(int minutes) {
        if (minutes < 60) return minutes + " мин";
        return (minutes / 60) + " ч" + (minutes % 60 == 0 ? "" : " " + (minutes % 60) + " мин");
    }

    /**
     * Следующее обновление. С начала дня до конца последнего урока виджет перерисовывается каждую минуту
     * (идущий урок, «через N мин», полоса), после конца уроков в полночь, чтобы сменились «Сегодня» и «Завтра».
     * Точный будильник (USE_EXACT_ALARM) не откладывается режимом сна; если его нет, просим обычный.
     */
    static void scheduleNext(Context context) {
        Calendar now = Calendar.getInstance();
        int minute = Schedule.nowMinutes(now);
        JSONObject data = Schedule.load(context);
        JSONArray list = data.optJSONArray(String.valueOf(Schedule.dayIndex(now)));
        int first = 24 * 60, last = -1;
        if (list != null && list.length() > 0) {
            JSONArray f = list.optJSONArray(0), l = list.optJSONArray(list.length() - 1);
            if (f != null && l != null) {
                first = Schedule.minutes(f.optString(0)) - 30;
                last = Schedule.minutes(l.optString(1));
            }
        }
        Calendar at = (Calendar) now.clone();
        at.set(Calendar.SECOND, 1);
        at.set(Calendar.MILLISECOND, 0);
        if (last >= 0 && minute >= first && minute < last) {
            at.add(Calendar.MINUTE, 1);
        } else {
            int target = last >= 0 && minute < first ? first : 24 * 60;
            at.set(Calendar.HOUR_OF_DAY, 0);
            at.set(Calendar.MINUTE, 0);
            at.add(Calendar.MINUTE, target);
        }
        Intent intent = new Intent(context, ScheduleWidget.class).setAction(ACTION_TICK);
        PendingIntent pending = PendingIntent.getBroadcast(context, 1, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) return;
        boolean exact = android.os.Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms();
        if (exact) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.getTimeInMillis(), pending);
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.getTimeInMillis(), pending);
    }
}

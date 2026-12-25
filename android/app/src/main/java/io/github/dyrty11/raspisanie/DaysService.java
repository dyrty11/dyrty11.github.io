package io.github.dyrty11.raspisanie;

import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;

/** Поставщик карточек дней для DaysWidget: первой идёт текущий день, дальше по порядку недели. */
public class DaysService extends RemoteViewsService {
    private static final int[] SLOT = {R.id.f0, R.id.f1, R.id.f2, R.id.f3, R.id.f4, R.id.f5, R.id.f6, R.id.f7};
    private static final int[] DOT = {R.id.b0, R.id.b1, R.id.b2, R.id.b3, R.id.b4, R.id.b5, R.id.b6, R.id.b7};
    private static final int[] TIME = {R.id.t0, R.id.t1, R.id.t2, R.id.t3, R.id.t4, R.id.t5, R.id.t6, R.id.t7};
    private static final int[] NAME = {R.id.n0, R.id.n1, R.id.n2, R.id.n3, R.id.n4, R.id.n5, R.id.n6, R.id.n7};
    private static final int[] HW = {R.id.h0, R.id.h1, R.id.h2, R.id.h3, R.id.h4, R.id.h5, R.id.h6, R.id.h7};
    private static final int[] ROOM = {R.id.r0, R.id.r1, R.id.r2, R.id.r3, R.id.r4, R.id.r5, R.id.r6, R.id.r7};

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new Factory(getApplicationContext());
    }

    private static final class Factory implements RemoteViewsFactory {
        private final Context context;
        private final ArrayList<Schedule.Pick> days = new ArrayList<>();
        private JSONObject data = new JSONObject();

        Factory(Context context) {
            this.context = context;
        }

        @Override
        public void onCreate() {
            onDataSetChanged();
        }

        @Override
        public void onDataSetChanged() {
            days.clear();
            try {
                load();
            } catch (Throwable ignored) {
                // пустой список: виджет покажет подсказку
            }
        }

        private void load() {
            Calendar now = Calendar.getInstance();
            data = Schedule.load(context);
            Schedule.Pick first = Schedule.pick(data, now);
            int start = first == null ? Schedule.dayIndex(now) : first.day;
            for (int i = 0; i < 7; i++) {
                int day = (start + i) % 7;
                if (day <= 5 && Schedule.hasLessons(data, day)) days.add(Schedule.pickFixed(data, now, day));
            }
        }

        @Override
        public void onDestroy() {
            days.clear();
        }

        @Override
        public int getCount() {
            return days.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.day_card);
            if (position < 0 || position >= days.size()) return views;
            try {
                fill(views, position);
            } catch (Throwable e) {
                // вместо вечной загрузки показываем причину в самой карточке
                for (int slot : SLOT) views.setViewVisibility(slot, android.view.View.GONE);
                views.setTextViewText(R.id.title, "Ошибка карточки");
                views.setViewVisibility(R.id.status, android.view.View.VISIBLE);
                views.setTextViewText(R.id.status, String.valueOf(e));
                views.setViewVisibility(R.id.more, android.view.View.GONE);
            }
            return views;
        }

        private void fill(RemoteViews views, int position) {
            Schedule.Pick pick = days.get(position);
            Calendar now = Calendar.getInstance();
            int minute = Schedule.nowMinutes(now);
            Calendar date = (Calendar) now.clone();
            date.add(Calendar.DAY_OF_YEAR, pick.shift);
            int muted = context.getResources().getColor(R.color.w_muted, null);
            int ink = context.getResources().getColor(R.color.w_ink, null);
            views.setTextViewText(R.id.title, Schedule.title(pick));
            String note = Schedule.note(data, pick.day);
            views.setViewVisibility(R.id.status, note.isEmpty() ? android.view.View.GONE : android.view.View.VISIBLE);
            views.setTextViewText(R.id.status, "Замена: " + note);
            int total = pick.lessons.length();
            int shown = Math.min(total, SLOT.length);
            for (int n = 0; n < SLOT.length; n++) {
                if (n >= shown) {
                    views.setViewVisibility(SLOT[n], android.view.View.GONE);
                    continue;
                }
                JSONArray lesson = pick.lessons.optJSONArray(n);
                if (lesson == null) {
                    views.setViewVisibility(SLOT[n], android.view.View.GONE);
                    continue;
                }
                boolean past = pick.shift == 0 && Schedule.minutes(lesson.optString(1)) <= minute;
                int color = Color.parseColor(lesson.optString(4, "#8b5cf6"));
                views.setViewVisibility(SLOT[n], android.view.View.VISIBLE);
                views.setTextColor(DOT[n], past ? (color & 0x00FFFFFF) | 0x59000000 : color);
                views.setTextViewText(TIME[n], lesson.optString(0));
                views.setTextViewText(NAME[n], lesson.optString(2));
                views.setTextColor(NAME[n], past ? muted : ink);
                views.setTextViewText(ROOM[n], lesson.optString(3));
                String hw = Schedule.homework(data, date, lesson.optString(0));
                views.setViewVisibility(HW[n], hw.isEmpty() ? android.view.View.GONE : android.view.View.VISIBLE);
                views.setTextViewText(HW[n], "Задано: " + hw);
            }
            views.setViewVisibility(R.id.more, total > shown ? android.view.View.VISIBLE : android.view.View.GONE);
            views.setTextViewText(R.id.more, "и ещё " + (total - shown));
            views.setOnClickFillInIntent(R.id.card, new Intent());
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

        @Override
        public boolean hasStableIds() {
            return true;
        }
    }
}

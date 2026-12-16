package io.github.dyrty11.raspisanie;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.util.Calendar;

/** Расписание хранится на телефоне: {"0":[["08:15","08:55","Биология","201","#10b981"], ...]}, 0 это понедельник. */
final class Schedule {
    static final String[] DAYS = {"Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"};
    private static final String PREFS = "schedule";

    /** Какой день показывать и сколько осталось до его конца. */
    static final class Pick {
        int day;
        int shift;
        JSONArray lessons;
    }

    static JSONObject load(Context context) {
        try {
            return withOverrides(new JSONObject(prefs(context).getString("data", "{}")), Calendar.getInstance());
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    /** Замены на даты ближайшей недели ложатся поверх обычных дней; заметка замены лежит под ключом "n" + день. */
    static JSONObject withOverrides(JSONObject data, Calendar now) throws Exception {
        JSONObject over = data.optJSONObject("over");
        if (over == null) return data;
        for (int shift = 0; shift < 7; shift++) {
            Calendar date = (Calendar) now.clone();
            date.add(Calendar.DAY_OF_YEAR, shift);
            JSONObject one = over.optJSONObject(dateKey(date));
            if (one == null) continue;
            String day = String.valueOf(dayIndex(date));
            data.put(day, one.optJSONArray("lessons") == null ? new JSONArray() : one.getJSONArray("lessons"));
            data.put("n" + day, one.optString("note", ""));
            data.put("c" + day, true);
        }
        return data;
    }

    static String dateKey(Calendar date) {
        return String.format(java.util.Locale.US, "%04d-%02d-%02d", date.get(Calendar.YEAR), date.get(Calendar.MONTH) + 1, date.get(Calendar.DAY_OF_MONTH));
    }

    /** Заметка замены для дня недели или пустая строка. */
    static String note(JSONObject data, int day) {
        return data.optString("n" + day, "");
    }

    /** Домашнее задание на урок: дата и время начала, либо пустая строка. */
    static String homework(JSONObject data, Calendar date, String start) {
        JSONObject hw = data.optJSONObject("hw");
        JSONObject one = hw == null ? null : hw.optJSONObject(dateKey(date));
        return one == null ? "" : one.optString(start, "");
    }

    static boolean changed(JSONObject data, int day) {
        return data.optBoolean("c" + day, false);
    }

    private static JSONArray cleanLessons(JSONArray list) throws Exception {
        JSONArray safe = new JSONArray();
        for (int i = 0; i < Math.min(list.length(), 14); i++) {
            JSONArray l = list.getJSONArray(i);
            String start = l.getString(0);
            String end = l.getString(1);
            if (!start.matches("\\d{2}:\\d{2}") || !end.matches("\\d{2}:\\d{2}")) throw new IllegalArgumentException("time");
            JSONArray item = new JSONArray();
            item.put(start).put(end).put(cut(l.getString(2), 60)).put(cut(l.optString(3, ""), 20));
            item.put(l.optString(4, "#8b5cf6").matches("#[0-9a-fA-F]{6}") ? l.optString(4) : "#8b5cf6");
            item.put(cut(l.optString(5, ""), 60));
            item.put(l.optBoolean(6, false));
            safe.put(item);
        }
        return safe;
    }

    /** Принимает JSON расписания, возвращает число уроков или -1, если формат неверный. */
    static int save(Context context, String json) {
        try {
            JSONObject data = new JSONObject(json.trim());
            JSONObject clean = new JSONObject();
            int count = 0;
            for (int day = 0; day < 7; day++) {
                JSONArray list = data.optJSONArray(String.valueOf(day));
                if (list == null || list.length() == 0) continue;
                JSONArray safe = cleanLessons(list);
                count += safe.length();
                clean.put(String.valueOf(day), safe);
            }
            JSONObject over = data.optJSONObject("over");
            if (over != null) {
                JSONObject safeOver = new JSONObject();
                java.util.Iterator<String> keys = over.keys();
                int dates = 0;
                while (keys.hasNext() && dates < 30) {
                    String key = keys.next();
                    JSONObject one = over.optJSONObject(key);
                    if (one == null || !key.matches("\\d{4}-\\d{2}-\\d{2}")) continue;
                    JSONObject item = new JSONObject();
                    item.put("note", cut(one.optString("note", ""), 100));
                    JSONArray lessons = one.optJSONArray("lessons");
                    item.put("lessons", lessons == null ? new JSONArray() : cleanLessons(lessons));
                    safeOver.put(key, item);
                    dates++;
                }
                if (dates > 0) clean.put("over", safeOver);
            }
            JSONObject hw = data.optJSONObject("hw");
            if (hw != null) {
                JSONObject safeHw = new JSONObject();
                java.util.Iterator<String> days = hw.keys();
                int dates = 0;
                while (days.hasNext() && dates < 40) {
                    String key = days.next();
                    JSONObject one = hw.optJSONObject(key);
                    if (one == null || !key.matches("\\d{4}-\\d{2}-\\d{2}")) continue;
                    JSONObject item = new JSONObject();
                    java.util.Iterator<String> starts = one.keys();
                    while (starts.hasNext()) {
                        String start = starts.next();
                        if (start.matches("\\d{2}:\\d{2}")) item.put(start, cut(one.optString(start, ""), 300));
                    }
                    safeHw.put(key, item);
                    dates++;
                }
                if (dates > 0) clean.put("hw", safeHw);
            }
            if (count == 0 && !clean.has("over")) return -1;
            prefs(context).edit().putString("data", clean.toString()).apply();
            return count;
        } catch (Exception e) {
            return -1;
        }
    }

    static String decodeLink(String encoded) {
        try {
            return new String(Base64.decode(encoded, Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return "";
        }
    }

    static int minutes(String time) {
        return Integer.parseInt(time.substring(0, 2)) * 60 + Integer.parseInt(time.substring(3, 5));
    }

    static int nowMinutes(Calendar now) {
        return now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);
    }

    static int dayIndex(Calendar date) {
        return (date.get(Calendar.DAY_OF_WEEK) + 5) % 7;
    }

    /** Сегодня, пока уроки не закончились, иначе ближайший день с уроками. */
    static Pick pick(JSONObject data, Calendar now) {
        int minute = nowMinutes(now);
        for (int shift = 0; shift < 8; shift++) {
            Calendar date = (Calendar) now.clone();
            date.add(Calendar.DAY_OF_YEAR, shift);
            int day = dayIndex(date);
            JSONArray list = data.optJSONArray(String.valueOf(day));
            if (list == null || list.length() == 0) continue;
            try {
                String lastEnd = list.getJSONArray(list.length() - 1).getString(1);
                if (shift == 0 && minutes(lastEnd) <= minute) continue;
            } catch (Exception e) {
                continue;
            }
            Pick pick = new Pick();
            pick.day = day;
            pick.shift = shift;
            pick.lessons = list;
            return pick;
        }
        return null;
    }

    /** Выбранный в виджете день: показываем его, пока не наступит следующая дата. -1, если выбор не нужен. */
    static int selectedDay(Context context, Calendar now) {
        SharedPreferences p = context.getSharedPreferences("widget", Context.MODE_PRIVATE);
        return p.getInt("stamp", 0) == stamp(now) ? p.getInt("day", -1) : -1;
    }

    static void setSelectedDay(Context context, Calendar now, int day) {
        context.getSharedPreferences("widget", Context.MODE_PRIVATE).edit().putInt("day", day).putInt("stamp", stamp(now)).apply();
    }

    private static int stamp(Calendar now) {
        return now.get(Calendar.YEAR) * 1000 + now.get(Calendar.DAY_OF_YEAR);
    }

    /** Конкретный день недели (0 это понедельник), даже если уроков в нём нет. */
    static Pick pickFixed(JSONObject data, Calendar now, int day) {
        Pick pick = new Pick();
        pick.day = day;
        pick.shift = (day - dayIndex(now) + 7) % 7;
        JSONArray list = data.optJSONArray(String.valueOf(day));
        pick.lessons = list == null ? new JSONArray() : list;
        return pick;
    }

    static boolean hasLessons(JSONObject data, int day) {
        JSONArray list = data.optJSONArray(String.valueOf(day));
        return list != null && list.length() > 0;
    }

    static String title(Pick pick) {
        if (pick == null) return "Расписание";
        if (pick.shift == 0) return "Сегодня · " + DAYS[pick.day].toLowerCase();
        if (pick.shift == 1) return "Завтра · " + DAYS[pick.day].toLowerCase();
        return DAYS[pick.day];
    }

    private static String cut(String s, int n) {
        return s.length() > n ? s.substring(0, n) : s;
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}

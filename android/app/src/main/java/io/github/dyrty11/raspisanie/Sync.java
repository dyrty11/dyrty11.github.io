package io.github.dyrty11.raspisanie;

import android.content.Context;
import android.content.SharedPreferences;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Расписание из бота: ссылка вставляется один раз, дальше телефон сам забирает правки и замены. */
final class Sync {
    private static final String PREFS = "sync";

    static String url(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("url", "");
    }

    /** Принимает ссылку вида https://…/w/… или возвращает false. */
    static boolean setUrl(Context context, String value) {
        String url = value == null ? "" : value.trim();
        if (!url.matches("https://[^\\s]+/w/[0-9a-f]{36}")) return false;
        SharedPreferences.Editor edit = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
        edit.putString("url", url).apply();
        SyncJob.ensure(context);
        Push.register(context);
        return true;
    }

    static void clear(Context context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove("url").apply();
        SyncJob.ensure(context);
    }

    /** Скачивает расписание и сохраняет его. Вызывать не из главного потока. Возвращает число уроков или -1. */
    static int pull(Context context) {
        String url = url(context);
        if (url.isEmpty()) return -1;
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(8000);
            if (connection.getResponseCode() != 200) return -1;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = connection.getInputStream()) {
                byte[] buffer = new byte[8192];
                int n;
                while ((n = in.read(buffer)) > 0 && out.size() < 512 * 1024) out.write(buffer, 0, n);
            }
            int count = Schedule.save(context, out.toString("UTF-8"));
            if (count >= 0) context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putLong("at", System.currentTimeMillis()).apply();
            return count;
        } catch (Exception e) {
            return -1;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    /** Забрать расписание в фоне и перерисовать виджет. */
    static void pullAsync(Context context) {
        if (url(context).isEmpty()) return;
        final Context app = context.getApplicationContext();
        new Thread(() -> {
            if (pull(app) >= 0) ScheduleWidget.refreshAll(app);
        }).start();
    }
}

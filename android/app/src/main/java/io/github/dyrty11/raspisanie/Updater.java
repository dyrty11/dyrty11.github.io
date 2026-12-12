package io.github.dyrty11.raspisanie;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Проверка новой версии: смотрим последний выпуск на GitHub, его тег android-N совпадает с номером версии. */
final class Updater {
    static final String APK = "https://github.com/dyrty11/dyrty11.github.io/releases/latest/download/raspisanie.apk";
    private static final String API = "https://api.github.com/repos/dyrty11/dyrty11.github.io/releases/latest";
    private static final String CHANNEL = "updates";

    static int current(Context context) {
        try {
            return context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    /** Номер последней версии или 0, если узнать не вышло. Вызывать не из главного потока. */
    static int latest() {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(API).openConnection();
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(8000);
            connection.setRequestProperty("Accept", "application/vnd.github+json");
            connection.setRequestProperty("User-Agent", "raspisanie-android");
            if (connection.getResponseCode() != 200) return 0;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = connection.getInputStream()) {
                byte[] buffer = new byte[8192];
                int n;
                while ((n = in.read(buffer)) > 0 && out.size() < 512 * 1024) out.write(buffer, 0, n);
            }
            String tag = new JSONObject(out.toString("UTF-8")).optString("tag_name");
            Matcher match = Pattern.compile("^android-(\\d+)$").matcher(tag);
            return match.matches() ? Integer.parseInt(match.group(1)) : 0;
        } catch (Exception e) {
            return 0;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    /** Для фоновой проверки: если вышла версия новее, о которой ещё не говорили, показываем уведомление. */
    static void checkAndNotify(Context context) {
        int latest = latest();
        android.content.SharedPreferences prefs = context.getSharedPreferences("updates", Context.MODE_PRIVATE);
        if (latest > 0) prefs.edit().putLong("checked", System.currentTimeMillis()).apply();
        if (latest <= current(context) || latest <= prefs.getInt("notified", 0)) return;

        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, "Обновления приложения", NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(context, 2, new Intent(Intent.ACTION_VIEW, Uri.parse(APK)),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new Notification.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("Вышло обновление «Расписания»")
                .setContentText("Версия 1." + latest + ". Нажмите, чтобы скачать.")
                .setContentIntent(open)
                .setAutoCancel(true)
                .build();
        manager.notify(1, notification);
        prefs.edit().putInt("notified", latest).apply();
    }
}

package io.github.dyrty11.raspisanie;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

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

    /** Последний выпуск: номер версии, адрес APK и контрольная сумма (если GitHub её отдал). */
    static final class Info {
        int version;
        String url = APK;
        String sha256 = "";
    }

    /** Сведения о последнем выпуске или null, если узнать не вышло. Вызывать не из главного потока. */
    static Info info() {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(API).openConnection();
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(8000);
            connection.setRequestProperty("Accept", "application/vnd.github+json");
            connection.setRequestProperty("User-Agent", "raspisanie-android");
            if (connection.getResponseCode() != 200) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = connection.getInputStream()) {
                byte[] buffer = new byte[8192];
                int n;
                while ((n = in.read(buffer)) > 0 && out.size() < 512 * 1024) out.write(buffer, 0, n);
            }
            JSONObject release = new JSONObject(out.toString("UTF-8"));
            Matcher match = Pattern.compile("^android-(\\d+)$").matcher(release.optString("tag_name"));
            if (!match.matches()) return null;
            Info info = new Info();
            info.version = Integer.parseInt(match.group(1));
            org.json.JSONArray assets = release.optJSONArray("assets");
            for (int i = 0; assets != null && i < assets.length(); i++) {
                JSONObject asset = assets.optJSONObject(i);
                if (asset != null && "raspisanie.apk".equals(asset.optString("name"))) {
                    String url = asset.optString("browser_download_url");
                    if (url.startsWith("https://github.com/dyrty11/dyrty11.github.io/releases/download/")) info.url = url;
                    String digest = asset.optString("digest");
                    if (digest.matches("sha256:[0-9a-fA-F]{64}")) info.sha256 = digest.substring(7).toLowerCase();
                }
            }
            return info;
        } catch (Exception e) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    /** Номер последней версии или 0, если узнать не вышло. Вызывать не из главного потока. */
    static int latest() {
        Info info = info();
        return info == null ? 0 : info.version;
    }

    /**
     * Для фоновой проверки: если вышла версия новее, пробуем поставить её сами (когда есть разрешение
     * на установку), иначе показываем уведомление, нажатие на него запускает установку в приложении.
     */
    static void checkAndNotify(Context context) {
        Info info = info();
        int latest = info == null ? 0 : info.version;
        android.content.SharedPreferences prefs = context.getSharedPreferences("updates", Context.MODE_PRIVATE);
        if (latest > 0) prefs.edit().putLong("checked", System.currentTimeMillis()).apply();
        if (latest <= current(context)) return;
        // одну и ту же версию сами пробуем ставить не чаще раза в сутки, чтобы не качать её по кругу при сбое
        long now = System.currentTimeMillis();
        if (Installer.allowed(context) && (prefs.getInt("tried", 0) != latest || now - prefs.getLong("triedAt", 0) > 24 * 3600 * 1000L)) {
            prefs.edit().putInt("tried", latest).putLong("triedAt", now).apply();
            if (Installer.downloadAndInstall(context, info, null) == null) return;
        }
        if (latest <= prefs.getInt("notified", 0)) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, "Обновления приложения", NotificationManager.IMPORTANCE_DEFAULT));
        Intent open = new Intent(context, MainActivity.class).putExtra(MainActivity.EXTRA_INSTALL, true).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(context, 2, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new Notification.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("Вышло обновление «Расписания»")
                .setContentText("Версия 1." + latest + ". Нажмите, чтобы установить.")
                .setContentIntent(pending)
                .setAutoCancel(true)
                .build();
        manager.notify(1, notification);
        prefs.edit().putInt("notified", latest).apply();
    }
}

package io.github.dyrty11.raspisanie;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * Установка обновления из самого приложения: скачивает APK из выпуска на GitHub, проверяет и отдаёт
 * системному установщику. Ключ подписи тот же, поэтому обновление ложится поверх. Скачивать файл вручную не нужно.
 * Пока приложение ставили не через него, система один раз спросит подтверждение; дальше (Android 12+) может ставить молча.
 */
final class Installer {
    static final String ACTION = "io.github.dyrty11.raspisanie.INSTALL_RESULT";
    private static final long MAX = 80L * 1024 * 1024;

    interface Progress {
        void percent(int value);
    }

    /** Разрешил ли пользователь этому приложению устанавливать приложения. */
    static boolean allowed(Context context) {
        return context.getPackageManager().canRequestPackageInstalls();
    }

    /** Скачать и запустить установку. Вызывать не из главного потока. null означает «установка передана системе», иначе текст ошибки. */
    static String downloadAndInstall(Context context, Updater.Info info, Progress progress) {
        try {
            if (info == null) info = Updater.info();
            if (info == null) return "Не получилось проверить версию. Проверьте интернет.";
            if (info.version <= Updater.current(context)) return "Установлена последняя версия.";
            File dir = new File(context.getCacheDir(), "update");
            dir.mkdirs();
            File file = new File(dir, "raspisanie.apk");
            download(info.url, file, progress);
            if (!info.sha256.isEmpty() && !info.sha256.equals(sha256(file))) {
                file.delete();
                return "Контрольная сумма файла не совпала, установка отменена.";
            }
            PackageInfo apk = context.getPackageManager().getPackageArchiveInfo(file.getPath(), 0);
            if (apk == null || !context.getPackageName().equals(apk.packageName) || apk.versionCode <= Updater.current(context)) {
                file.delete();
                return "Скачанный файл не подходит. Попробуйте позже.";
            }
            install(context, file);
            return null;
        } catch (Exception e) {
            return "Не получилось скачать обновление. Проверьте интернет.";
        }
    }

    private static void download(String url, File file, Progress progress) throws Exception {
        if (!url.startsWith("https://github.com/")) throw new IllegalArgumentException("url");
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        try {
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(30000);
            connection.setRequestProperty("User-Agent", "raspisanie-android");
            if (connection.getResponseCode() != 200) throw new java.io.IOException("http " + connection.getResponseCode());
            long total = connection.getContentLengthLong();
            long done = 0;
            int last = -1;
            try (InputStream in = connection.getInputStream(); OutputStream out = new FileOutputStream(file)) {
                byte[] buffer = new byte[16384];
                int n;
                while ((n = in.read(buffer)) > 0) {
                    out.write(buffer, 0, n);
                    done += n;
                    if (done > MAX) throw new java.io.IOException("size");
                    int percent = total > 0 ? (int) (done * 100 / total) : 0;
                    if (progress != null && percent / 10 != last / 10) {
                        last = percent;
                        progress.percent(percent);
                    }
                }
            }
            if (done < 100 * 1024) throw new java.io.IOException("small");
        } finally {
            connection.disconnect();
        }
    }

    private static String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(file)) {
            byte[] buffer = new byte[16384];
            int n;
            while ((n = in.read(buffer)) > 0) digest.update(buffer, 0, n);
        }
        StringBuilder hex = new StringBuilder();
        for (byte b : digest.digest()) hex.append(String.format(java.util.Locale.US, "%02x", b));
        return hex.toString();
    }

    private static void install(Context context, File file) throws Exception {
        PackageInstaller installer = context.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(context.getPackageName());
        if (android.os.Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = installer.createSession(params);
        try (PackageInstaller.Session session = installer.openSession(id)) {
            try (OutputStream out = session.openWrite("raspisanie.apk", 0, file.length()); InputStream in = new FileInputStream(file)) {
                byte[] buffer = new byte[16384];
                int n;
                while ((n = in.read(buffer)) > 0) out.write(buffer, 0, n);
                session.fsync(out);
            }
            Intent result = new Intent(context, InstallReceiver.class).setAction(ACTION);
            PendingIntent pending = PendingIntent.getBroadcast(context, id, result, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
            session.commit(pending.getIntentSender());
        }
    }
}

package io.github.dyrty11.raspisanie;

import android.content.Context;
import android.content.res.AssetManager;

import com.google.android.gms.tasks.Task;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.FirebaseMessaging;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Мгновенные обновления через Firebase Cloud Messaging. Работает, только если в assets лежит firebase.json
 * (проект, приложение, ключ, номер отправителя: это открытые клиентские значения, не секрет).
 * Без файла всё остальное работает как раньше: расписание забирается по таймеру.
 */
final class Push {
    private Push() {}

    /** Включает Firebase, если есть настройки. Возвращает false, когда пуш не настроен. */
    static boolean init(Context context) {
        try {
            if (!FirebaseApp.getApps(context).isEmpty()) return true;
            AssetManager assets = context.getAssets();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = assets.open("firebase.json")) {
                byte[] buffer = new byte[2048];
                int n;
                while ((n = in.read(buffer)) > 0) out.write(buffer, 0, n);
            }
            JSONObject json = new JSONObject(out.toString("UTF-8"));
            FirebaseOptions options = new FirebaseOptions.Builder()
                    .setProjectId(json.getString("projectId"))
                    .setApplicationId(json.getString("appId"))
                    .setApiKey(json.getString("apiKey"))
                    .setGcmSenderId(json.getString("senderId"))
                    .build();
            FirebaseApp.initializeApp(context, options);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** Сообщает боту адрес этого телефона для пуша. Нужна ссылка из бота. */
    static void register(Context context) {
        final Context app = context.getApplicationContext();
        if (Sync.url(app).isEmpty() || !init(app)) return;
        try {
            Task<String> task = FirebaseMessaging.getInstance().getToken();
            task.addOnSuccessListener(token -> send(app, token));
        } catch (Exception ignored) {
            // без Google-сервисов пуша нет, останется таймер
        }
    }

    static void send(Context context, String fcm) {
        final String url = Sync.url(context);
        final int at = url.indexOf("/w/");
        if (at < 0 || fcm == null || fcm.isEmpty()) return;
        final String endpoint = url.substring(0, at) + "/api/push";
        final String body = "{\"token\":\"" + url.substring(at + 3) + "\",\"fcm\":\"" + fcm + "\"}";
        new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(endpoint).openConnection();
                connection.setRequestMethod("POST");
                connection.setConnectTimeout(8000);
                connection.setReadTimeout(8000);
                connection.setDoOutput(true);
                connection.setRequestProperty("content-type", "application/json");
                try (OutputStream out = connection.getOutputStream()) {
                    out.write(body.getBytes("UTF-8"));
                }
                connection.getResponseCode();
            } catch (Exception ignored) {
                // повторится при следующем запуске
            } finally {
                if (connection != null) connection.disconnect();
            }
        }).start();
    }
}

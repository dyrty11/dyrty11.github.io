package io.github.dyrty11.raspisanie;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

/** Принимает пуш «расписание изменилось»: скачивает его и сразу перерисовывает виджет. */
public class PushService extends FirebaseMessagingService {
    @Override
    public void onNewToken(String token) {
        Push.send(getApplicationContext(), token);
    }

    @Override
    public void onMessageReceived(RemoteMessage message) {
        if (!"sync".equals(message.getData().get("type"))) return;
        // сервис уже работает в фоновом потоке, поэтому качаем прямо здесь
        if (Sync.pull(getApplicationContext()) >= 0) ScheduleWidget.refreshAll(getApplicationContext());
    }
}

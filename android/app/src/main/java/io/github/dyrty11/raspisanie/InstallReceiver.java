package io.github.dyrty11.raspisanie;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;

/** Ответ системного установщика: просит подтверждение, сообщает об ошибке. После успеха приложение запускается заново само. */
public class InstallReceiver extends BroadcastReceiver {
    @Override
    @SuppressWarnings("deprecation")
    public void onReceive(Context context, Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_SUCCESS) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) manager.createNotificationChannel(new NotificationChannel("updates", "Обновления приложения", NotificationManager.IMPORTANCE_DEFAULT));
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            // системе нужно подтверждение: окно открываем сразу, если приложение на экране, иначе даём уведомление
            Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm == null) return;
            if (MainActivity.visible) {
                try {
                    context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                    return;
                } catch (Exception ignored) {
                    // ниже покажем уведомление
                }
            }
            if (manager == null) return;
            PendingIntent open = PendingIntent.getActivity(context, 3, confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            manager.notify(2, new Notification.Builder(context, "updates").setSmallIcon(R.drawable.ic_stat)
                    .setContentTitle("Обновление готово к установке").setContentText("Нажмите, чтобы подтвердить.")
                    .setContentIntent(open).setAutoCancel(true).build());
            return;
        }
        String message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
        context.getSharedPreferences("updates", Context.MODE_PRIVATE).edit().putString("error", message == null ? "" : message).apply();
        if (manager == null) return;
        Intent open = new Intent(context, MainActivity.class).putExtra(MainActivity.EXTRA_INSTALL, true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent pending = PendingIntent.getActivity(context, 4, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        manager.notify(3, new Notification.Builder(context, "updates").setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("Обновление не установилось").setContentText("Нажмите, чтобы попробовать ещё раз.")
                .setContentIntent(pending).setAutoCancel(true).build());
    }
}

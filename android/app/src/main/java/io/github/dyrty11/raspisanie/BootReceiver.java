package io.github.dyrty11.raspisanie;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** После перезагрузки и после установки новой версии заново включает фоновую проверку обновлений и обновляет виджет. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        UpdateJob.ensure(context);
        try {
            ScheduleWidget.refreshAll(context);
        } catch (Throwable ignored) {
            // виджет обновится сам
        }
    }
}

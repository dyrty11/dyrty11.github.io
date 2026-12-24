package io.github.dyrty11.raspisanie;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;

/** Второй виджет: карточки дней недели в списке, прокручиваются пальцем (прокрутку делает система). */
public class DaysWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_days);
            Intent service = new Intent(context, DaysService.class).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
            service.setData(Uri.parse(service.toUri(Intent.URI_INTENT_SCHEME)));
            views.setRemoteAdapter(R.id.stack, service);
            views.setEmptyView(R.id.stack, R.id.empty);
            views.setTextViewText(R.id.empty, "Откройте приложение и добавьте расписание");
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            views.setPendingIntentTemplate(R.id.stack, PendingIntent.getActivity(context, 2, new Intent(context, MainActivity.class), flags));
            manager.updateAppWidget(id, views);
        }
        refresh(context);
    }

    /** Данные расписания изменились: карточки перечитываются. */
    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, DaysWidget.class));
        if (ids.length > 0) manager.notifyAppWidgetViewDataChanged(ids, R.id.stack);
    }
}

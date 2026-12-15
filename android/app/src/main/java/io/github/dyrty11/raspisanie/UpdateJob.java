package io.github.dyrty11.raspisanie;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

/**
 * Проверка новой версии в фоне, когда приложение закрыто. Периодическое задание раз в 6 часов
 * и разовая проверка, если последняя была давно. Система сбрасывает задания при обновлении приложения,
 * поэтому их заново ставят и приложение, и виджет, и приёмник перезагрузки (BootReceiver).
 */
public class UpdateJob extends JobService {
    private static final int PERIODIC_ID = 44;
    private static final int NOW_ID = 43;
    private static final long PERIOD = 6 * 60 * 60 * 1000L;

    /** Можно вызывать сколько угодно раз: уже стоящее задание не дублируется. */
    static void ensure(Context context) {
        try {
            JobScheduler scheduler = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (scheduler == null) return;
            scheduler.cancel(42); // задание прежних версий, раз в 12 часов
            SyncJob.ensure(context);
            boolean periodic = false;
            for (JobInfo job : scheduler.getAllPendingJobs()) {
                if (job.getId() == PERIODIC_ID) periodic = true;
            }
            if (!periodic) {
                scheduler.schedule(new JobInfo.Builder(PERIODIC_ID, new ComponentName(context, UpdateJob.class))
                        .setPeriodic(PERIOD)
                        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                        .setPersisted(true)
                        .build());
            }
            long last = context.getSharedPreferences("updates", Context.MODE_PRIVATE).getLong("checked", 0);
            if (System.currentTimeMillis() - last > PERIOD) {
                scheduler.schedule(new JobInfo.Builder(NOW_ID, new ComponentName(context, UpdateJob.class))
                        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                        .setMinimumLatency(2000)
                        .build());
            }
        } catch (Throwable ignored) {
            // проверка повторится при следующем событии
        }
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        final Context context = getApplicationContext();
        new Thread(() -> {
            try {
                Updater.checkAndNotify(context);
                if (Sync.pull(context) >= 0) ScheduleWidget.refreshAll(context);
            } catch (Throwable ignored) {
                // сбой сети не должен ронять службу
            } finally {
                jobFinished(params, false);
            }
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }
}

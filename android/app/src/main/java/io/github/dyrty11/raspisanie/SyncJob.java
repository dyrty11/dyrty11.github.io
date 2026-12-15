package io.github.dyrty11.raspisanie;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

/** Расписание из бота каждые 15 минут (меньше система не позволяет), пока вставлена ссылка. */
public class SyncJob extends JobService {
    private static final int ID = 45;
    private static final long PERIOD = 15 * 60 * 1000L;

    static void ensure(Context context) {
        try {
            JobScheduler scheduler = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (scheduler == null) return;
            if (Sync.url(context).isEmpty()) {
                scheduler.cancel(ID);
                return;
            }
            for (JobInfo job : scheduler.getAllPendingJobs()) {
                if (job.getId() == ID) return;
            }
            scheduler.schedule(new JobInfo.Builder(ID, new ComponentName(context, SyncJob.class))
                    .setPeriodic(PERIOD)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPersisted(true)
                    .build());
        } catch (Throwable ignored) {
            // повторится при следующем событии
        }
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        final Context context = getApplicationContext();
        new Thread(() -> {
            try {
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

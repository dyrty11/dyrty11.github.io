package io.github.dyrty11.raspisanie;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends Activity {
    private static final String PAGE = "https://dyrty11.github.io/raspisanie.html";
    private static final int INK = Color.parseColor("#FFFFFF");
    private static final int MUTED = Color.parseColor("#B8FFFFFF");
    private static final int ACCENT = Color.parseColor("#2A2A2A");
    private static final int TITLE = Color.parseColor("#7AA6F2");
    private LinearLayout content;
    private int newer;
    static final String EXTRA_INSTALL = "install";
    /** Приложение на экране: тогда окно подтверждения установки открывается сразу, а не уведомлением. */
    static volatile boolean visible;
    private boolean wantInstall;
    private boolean installing;
    private String updateText = "";

    @Override
    protected void onResume() {
        super.onResume();
        visible = true;
    }

    @Override
    protected void onPause() {
        visible = false;
        super.onPause();
    }

    /** Скачать обновление и поставить его, не выходя из приложения. */
    private void startInstall() {
        if (installing) return;
        if (!Installer.allowed(this)) {
            Toast.makeText(this, "Разрешите установку из этого приложения, вернитесь и нажмите кнопку ещё раз.", Toast.LENGTH_LONG).show();
            startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
            return;
        }
        installing = true;
        updateText = "Скачиваю… 0%";
        render();
        new Thread(() -> {
            String error = Installer.downloadAndInstall(this, null, p -> runOnUiThread(() -> {
                updateText = "Скачиваю… " + p + "%";
                render();
            }));
            runOnUiThread(() -> {
                installing = false;
                updateText = error == null ? "Файл скачан. Система ставит обновление, приложение перезапустится само." : error;
                render();
            });
        }).start();
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        ScrollView scroll = new ScrollView(this);
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(20);
        content.setPadding(pad, dp(36), pad, pad);
        scroll.addView(content, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        scroll.setBackgroundColor(Color.BLACK);
        setContentView(scroll);
        installCrashLog();
        String trace = getSharedPreferences("crash", MODE_PRIVATE).getString("trace", null);
        if (trace != null) {
            showCrash(trace);
            return;
        }
        start();
    }

    private void start() {
        handle(getIntent());
        render();
        if (wantInstall) {
            wantInstall = false;
            startInstall();
        }
        // сбой фоновой проверки обновлений не должен мешать открытию приложения
        try {
            startUpdateChecks();
            Sync.pullAsync(this);
        } catch (Throwable ignored) {
            // обновления проверятся при следующем запуске
        }
    }

    /** Если приложение вылетит, при следующем запуске покажем причину, чтобы её можно было прислать. */
    private void installCrashLog() {
        final android.content.SharedPreferences crash = getSharedPreferences("crash", MODE_PRIVATE);
        final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            try {
                java.io.StringWriter writer = new java.io.StringWriter();
                error.printStackTrace(new java.io.PrintWriter(writer));
                crash.edit().putString("trace", writer.toString()).commit();
            } catch (Throwable ignored) {
                // записать не вышло, продолжаем обычное завершение
            }
            if (previous != null) previous.uncaughtException(thread, error);
        });
    }

    private void showCrash(final String trace) {
        content.removeAllViews();
        text("Приложение закрылось с ошибкой", 20, INK, true);
        text("Скопируйте текст ниже и пришлите разработчику, он поправит.", 14, MUTED, false).setPadding(0, dp(8), 0, dp(10));
        TextView details = text(trace.length() > 1800 ? trace.substring(0, 1800) : trace, 11, MUTED, false);
        details.setTextIsSelectable(true);
        button("Скопировать текст ошибки", true, v -> {
            ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            clipboard.setPrimaryClip(ClipData.newPlainText("ошибка", trace));
            Toast.makeText(this, "Скопировано", Toast.LENGTH_SHORT).show();
        });
        button("Продолжить", false, v -> {
            getSharedPreferences("crash", MODE_PRIVATE).edit().remove("trace").apply();
            content.removeAllViews();
            start();
        });
    }

    /** Фоновая проверка раз в 6 часов, разовое разрешение на уведомления и проверка при открытии. */
    private void startUpdateChecks() {
        UpdateJob.ensure(this);
        android.content.SharedPreferences prefs = getSharedPreferences("updates", MODE_PRIVATE);
        if (android.os.Build.VERSION.SDK_INT >= 33 && !prefs.getBoolean("asked", false)
                && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            prefs.edit().putBoolean("asked", true).apply();
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 1);
        }
        new Thread(() -> {
            int latest = Updater.latest();
            if (latest > Updater.current(this)) {
                runOnUiThread(() -> {
                    newer = latest;
                    render();
                });
            }
        }).start();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handle(intent);
        render();
        if (wantInstall) {
            wantInstall = false;
            startInstall();
        }
    }

    /** Ссылка «Открыть в приложении» со страницы: raspisanie://import?d=... */
    private void handle(Intent intent) {
        if (intent != null && intent.getBooleanExtra(EXTRA_INSTALL, false)) {
            intent.removeExtra(EXTRA_INSTALL);
            wantInstall = true;
        }
        Uri uri = intent == null ? null : intent.getData();
        if (uri == null || !"raspisanie".equals(uri.getScheme())) return;
        String encoded = uri.getQueryParameter("d");
        saved(encoded == null ? -1 : Schedule.save(this, Schedule.decodeLink(encoded)));
    }

    /** Ручная проверка: приложение само проверяет раз в 6 часов в фоне, эта кнопка нужна, чтобы не ждать. */
    private void checkNow() {
        Toast.makeText(this, "Проверяю…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            final int latest = Updater.latest();
            runOnUiThread(() -> {
                if (latest == 0) {
                    Toast.makeText(this, "Не получилось проверить. Проверьте интернет.", Toast.LENGTH_LONG).show();
                } else if (latest > Updater.current(this)) {
                    newer = latest;
                    render();
                } else {
                    Toast.makeText(this, "Установлена последняя версия", Toast.LENGTH_SHORT).show();
                }
            });
        }).start();
    }

    private void pasteFromClipboard() {
        ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        ClipData clip = clipboard.getPrimaryClip();
        CharSequence text = clip != null && clip.getItemCount() > 0 ? clip.getItemAt(0).coerceToText(this) : null;
        saved(text == null ? -1 : Schedule.save(this, text.toString()));
        render();
    }

    /** Ссылка из бота: запоминаем и сразу забираем расписание. */
    private void pasteSyncLink() {
        ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        ClipData clip = clipboard.getPrimaryClip();
        CharSequence text = clip != null && clip.getItemCount() > 0 ? clip.getItemAt(0).coerceToText(this) : null;
        if (text == null || !Sync.setUrl(this, text.toString())) {
            Toast.makeText(this, "В буфере нет ссылки из бота. Скопируйте её в мини-приложении.", Toast.LENGTH_LONG).show();
            return;
        }
        syncNow();
    }

    private void syncNow() {
        Toast.makeText(this, "Забираю расписание…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            final int count = Sync.pull(this);
            runOnUiThread(() -> {
                if (count < 0) {
                    Toast.makeText(this, "Не получилось. Проверьте интернет и ссылку.", Toast.LENGTH_LONG).show();
                } else {
                    ScheduleWidget.refreshAll(this);
                    Toast.makeText(this, "Расписание обновлено, уроков: " + count, Toast.LENGTH_SHORT).show();
                    render();
                }
            });
        }).start();
    }

    private void saved(int count) {
        if (count < 0) {
            Toast.makeText(this, "Не получилось. Скопируйте расписание на странице заново.", Toast.LENGTH_LONG).show();
            return;
        }
        ScheduleWidget.refreshAll(this);
        Toast.makeText(this, "Расписание сохранено, уроков: " + count, Toast.LENGTH_SHORT).show();
    }

    private void render() {
        content.removeAllViews();
        text("Расписание", 30, INK, true);
        if (newer > 0) {
            text("Вышла новая версия 1." + newer, 15, TITLE, true).setPadding(0, dp(14), 0, 0);
            if (!updateText.isEmpty()) text(updateText, 13, MUTED, false).setPadding(0, dp(6), 0, 0);
            if (!installing) button("Установить обновление", true, v -> startInstall());
            if (!installing && !updateText.isEmpty()) button("Скачать файл вручную", false, v -> startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(Updater.APK))));
        }
        JSONObject data = Schedule.load(this);

        if (data.length() == 0) {
            text("Расписания пока нет.", 16, INK, false).setPadding(0, dp(12), 0, 0);
            text("1. Откройте страницу и добавьте PDF или текст из «Моей школы».\n"
                    + "2. Нажмите «Открыть в приложении» или «Скопировать для Android».\n"
                    + "3. Вернитесь сюда: если копировали, нажмите «Вставить из буфера».", 14, MUTED, false).setPadding(0, dp(8), 0, 0);
        } else {
            LinearLayout root = content;
            for (int day = 0; day < 7; day++) {
                JSONArray list = data.optJSONArray(String.valueOf(day));
                if (list == null || list.length() == 0) continue;
                // каждый день лежит на своей карточке
                LinearLayout card = new LinearLayout(this);
                card.setOrientation(LinearLayout.VERTICAL);
                card.setBackground(flat(Color.parseColor("#141414"), Color.TRANSPARENT, 22));
                card.setPadding(dp(16), dp(12), dp(16), dp(12));
                LinearLayout.LayoutParams cardParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                cardParams.topMargin = dp(14);
                root.addView(card, cardParams);
                content = card;
                text(Schedule.DAYS[day], 15, TITLE, true).setPadding(0, 0, 0, dp(4));
                for (int i = 0; i < list.length(); i++) {
                    JSONArray l = list.optJSONArray(i);
                    if (l == null) continue;
                    String room = l.optString(3);
                    text(l.optString(0) + "  " + l.optString(2) + (room.isEmpty() ? "" : "  · " + room), 14, INK, false);
                }
                content = root;
            }
        }

        if (android.os.Build.VERSION.SDK_INT >= 33
                && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            text("Уведомления выключены, поэтому сообщение о новой версии не придёт.", 13, MUTED, false).setPadding(0, dp(22), 0, 0);
            button("Включить уведомления", false, v -> startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName())));
        }
        button("Открыть страницу с расписанием", true, v -> startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(PAGE))));
        if (Sync.url(this).isEmpty()) {
            button("Вставить ссылку из бота", true, v -> pasteSyncLink());
            text("Скопируйте ссылку в мини-приложении бота: тогда расписание и замены приходят сами.", 13, MUTED, false).setPadding(0, dp(8), 0, 0);
        } else {
            button("Обновить из бота", false, v -> syncNow());
            button("Отключить связь с ботом", false, v -> { Sync.clear(this); render(); });
        }
        button("Вставить из буфера", false, v -> pasteFromClipboard());
        button("Проверить обновления", false, v -> checkNow());
        text("Виджет: удерживайте пустое место на главном экране, выберите «Виджеты» и «Расписание». Размер можно менять.", 13, MUTED, false)
                .setPadding(0, dp(22), 0, 0);
        text("Данные хранятся на этом телефоне. Сеть нужна для проверки новых версий и, если вставлена ссылка, для расписания из бота.", 13, MUTED, false).setPadding(0, dp(6), 0, 0);
        text("Версия 1." + Updater.current(this), 12, MUTED, false).setPadding(0, dp(6), 0, 0);
    }

    private TextView text(String value, int sp, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        view.setTextColor(color);
        view.setLineSpacing(0, 1.15f);
        if (bold) view.setTypeface(Typeface.DEFAULT_BOLD);
        content.addView(view);
        return view;
    }

    private void button(String label, boolean primary, View.OnClickListener listener) {
        Button button = new Button(this);
        button.setText(label);
        button.setAllCaps(false);
        button.setTextColor(primary ? Color.WHITE : INK);
        button.setBackground(flat(primary ? Color.parseColor("#333333") : Color.parseColor("#141414"), Color.TRANSPARENT, 26));
        button.setStateListAnimator(null);
        button.setOnClickListener(listener);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48));
        params.topMargin = dp(primary ? 26 : 10);
        params.gravity = Gravity.CENTER;
        content.addView(button, params);
    }

    private android.graphics.drawable.Drawable flat(int fill, int stroke, int radius) {
        android.graphics.drawable.GradientDrawable shape = new android.graphics.drawable.GradientDrawable();
        shape.setColor(fill);
        shape.setCornerRadius(dp(radius));
        shape.setStroke(dp(1), stroke);
        return shape;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}

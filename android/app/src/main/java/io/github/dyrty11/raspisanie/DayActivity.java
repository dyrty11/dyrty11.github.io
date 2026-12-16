package io.github.dyrty11.raspisanie;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.Calendar;

/** Экран дня: тот же вид, что и на iPhone. Урок раскрывается плавно, идущий мигает, прогресс едет. Грузит только свой файл из assets. */
public class DayActivity extends Activity {
    static final String EXTRA_DAY = "day";
    static final String EXTRA_LESSON = "lesson";

    static Intent open(Context context, int day, int lesson) {
        return new Intent(context, DayActivity.class).putExtra(EXTRA_DAY, day).putExtra(EXTRA_LESSON, lesson)
                .setData(android.net.Uri.parse("raspisanie://day/" + day + "/" + lesson))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(Color.BLACK));
        getWindow().setStatusBarColor(Color.BLACK);
        getWindow().setNavigationBarColor(Color.BLACK);
        WebView web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if ("settings".equals(request.getUrl().getHost())) {
                    startActivity(new Intent(DayActivity.this, MainActivity.class));
                    finish();
                }
                return true;
            }
        });
        setContentView(web);
        web.loadDataWithBaseURL("https://localhost/", build(), "text/html", "UTF-8", null);
    }

    /** Подставляет в страницу неделю с заменами, текущую минуту, стартовый день и раскрытый урок. */
    private String build() {
        Calendar now = Calendar.getInstance();
        JSONObject data = Schedule.load(this);
        int chosen = getIntent().getIntExtra(EXTRA_DAY, -1);
        Schedule.Pick auto = Schedule.pick(data, now);
        int start = chosen >= 0 ? Math.min(5, chosen) : auto == null ? Math.min(5, Schedule.dayIndex(now)) : Math.min(5, auto.day);
        JSONArray week = new JSONArray();
        try {
            for (int day = 0; day < 6; day++) {
                Schedule.Pick pick = Schedule.pickFixed(data, now, day);
                Calendar date = (Calendar) now.clone();
                date.add(Calendar.DAY_OF_YEAR, pick.shift);
                JSONObject one = new JSONObject();
                one.put("index", day);
                one.put("name", Schedule.DAYS[day]);
                one.put("shift", pick.shift);
                one.put("date", date.get(Calendar.DAY_OF_MONTH) + "." + String.format(java.util.Locale.US, "%02d", date.get(Calendar.MONTH) + 1));
                one.put("note", Schedule.note(data, day));
                one.put("list", pick.lessons == null ? new JSONArray() : pick.lessons);
                week.put(one);
            }
            return readAsset()
                    .replace("__WEEK__", week.toString().replace("<", "\\u003c"))
                    .replace("__NOW__", String.valueOf(Schedule.nowMinutes(now)))
                    .replace("__START__", String.valueOf(start))
                    .replace("__OPEN__", String.valueOf(getIntent().getIntExtra(EXTRA_LESSON, -1)));
        } catch (Exception e) {
            return "<body style='background:#000;color:#fff'>Не удалось показать расписание</body>";
        }
    }

    private String readAsset() throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (InputStream in = getAssets().open("day.html")) {
            byte[] buffer = new byte[8192];
            int n;
            while ((n = in.read(buffer)) > 0) out.write(buffer, 0, n);
        }
        return out.toString("UTF-8");
    }
}

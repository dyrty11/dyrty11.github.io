package io.github.dyrty11.raspisanie;

import android.app.Application;

public class App extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        Push.register(this);
    }
}

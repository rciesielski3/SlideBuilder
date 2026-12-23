package com.adateo.slidebuilder;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);
        // without a WebView Capacitor shows a fallback layout and never creates the bridge
        if (getBridge() != null) {
            // the WebView is white until the page paints
            getBridge().getWebView().setBackgroundColor(getColor(R.color.splash_background));
        }
        EdgeToEdge.enable(this);
        // Capacitor's SystemBars hides the bars but leaves the default behavior, where one swipe reveals them for good
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView())
            .setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }
}

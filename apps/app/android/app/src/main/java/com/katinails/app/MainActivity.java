package com.katinails.app;

import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.WebView;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    /** Pase lo que pase, la pantalla de carga se retira a los 4 s. */
    private static final long MAX_SPLASH_MS = 4000;

    private volatile boolean pageLoaded = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);

        final long start = SystemClock.uptimeMillis();
        final long animation = getResources().getInteger(R.integer.splash_animation_ms);
        getBridge()
            .addWebViewListener(
                new WebViewListener() {
                    @Override
                    public void onPageLoaded(WebView webView) {
                        pageLoaded = true;
                    }
                }
            );

        // Espera a que el logo se forme y la app cargue: nunca se ve una pantalla vacía.
        splash.setKeepOnScreenCondition(() -> {
            long elapsed = SystemClock.uptimeMillis() - start;
            return elapsed < MAX_SPLASH_MS && (elapsed < animation || !pageLoaded);
        });
        // Se desvanece y le avisa a la bienvenida (welcome.ts) que ya puede empezar.
        splash.setOnExitAnimationListener(provider ->
            provider
                .getView()
                .animate()
                .alpha(0f)
                .setDuration(160)
                .withEndAction(() -> {
                    provider.remove();
                    getBridge()
                        .getWebView()
                        .evaluateJavascript(
                            "window.splashGone=true;window.dispatchEvent(new Event('splash-gone'))",
                            null
                        );
                })
        );
    }
}

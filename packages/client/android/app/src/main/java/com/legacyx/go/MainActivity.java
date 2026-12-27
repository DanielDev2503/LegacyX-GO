package com.legacyx.go;

import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

public class MainActivity extends BridgeActivity {
    private static final int DARK_BG_COLOR = Color.parseColor("#050811");
    private static final int VIDEO_POSTER_COLOR = Color.parseColor("#02050b");

    private final Runnable hideBarsRunnable = this::applyImmersiveSystemBars;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(PlayGamesPlugin.class);
        super.onCreate(savedInstanceState);

        // Dark edge-to-edge window background so no white flash ever appears
        getWindow().setBackgroundDrawable(new ColorDrawable(DARK_BG_COLOR));

        View decorView = getWindow().getDecorView();
        ViewCompat.setOnApplyWindowInsetsListener(decorView, (v, insets) -> {
            boolean imeVisible = insets.isVisible(WindowInsetsCompat.Type.ime());
            boolean systemBarsVisible =
                insets.isVisible(WindowInsetsCompat.Type.navigationBars()) ||
                insets.isVisible(WindowInsetsCompat.Type.statusBars());
            if (!imeVisible && systemBarsVisible) {
                v.removeCallbacks(hideBarsRunnable);
                v.postDelayed(hideBarsRunnable, 120);
            }
            return ViewCompat.onApplyWindowInsets(v, insets);
        });

        applyImmersiveSystemBars();
        applyHighRefreshRateMode();
        configureWebViewPerformance();
    }

    @Override
    public void onStart() {
        super.onStart();
        applyImmersiveSystemBars();
        applyHighRefreshRateMode();
    }

    @Override
    public void onResume() {
        super.onResume();
        applyImmersiveSystemBars();
        applyHighRefreshRateMode();
        View decorView = getWindow().getDecorView();
        decorView.removeCallbacks(hideBarsRunnable);
        decorView.postDelayed(hideBarsRunnable, 180);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersiveSystemBars();
        }
    }

    @SuppressWarnings("deprecation")
    private void applyImmersiveSystemBars() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                WindowManager.LayoutParams lp = getWindow().getAttributes();
                lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
                getWindow().setAttributes(lp);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                WindowManager.LayoutParams lp = getWindow().getAttributes();
                lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                getWindow().setAttributes(lp);
            }

            WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
            View decorView = getWindow().getDecorView();
            WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), decorView);
            if (controller != null) {
                controller.setAppearanceLightStatusBars(false);
                controller.setAppearanceLightNavigationBars(false);
                controller.setSystemBarsBehavior(
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                );
                controller.hide(WindowInsetsCompat.Type.systemBars());
            }

            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
                decorView.setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                );
            }
        } catch (Throwable ignored) {
            // Keep activity alive if a specific OEM ROM rejects an immersive flag
        }
    }

    private void applyHighRefreshRateMode() {
        try {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Display display = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? getDisplay()
                    : getWindowManager().getDefaultDisplay();
                if (display != null) {
                    Display.Mode current = display.getMode();
                    Display.Mode[] modes = display.getSupportedModes();
                    Display.Mode best = current;
                    for (Display.Mode mode : modes) {
                        if (mode.getPhysicalWidth() == current.getPhysicalWidth()
                            && mode.getPhysicalHeight() == current.getPhysicalHeight()
                            && mode.getRefreshRate() > best.getRefreshRate()) {
                            best = mode;
                        }
                    }
                    WindowManager.LayoutParams lp = getWindow().getAttributes();
                    if (lp.preferredDisplayModeId != best.getModeId()) {
                        lp.preferredDisplayModeId = best.getModeId();
                        lp.preferredRefreshRate = best.getRefreshRate();
                        getWindow().setAttributes(lp);
                    }
                }
            }
        } catch (Throwable ignored) {
            // Keep activity running if OEM ROM rejects preferred display mode
        }
    }

    private void configureWebViewPerformance() {
        if (this.bridge == null) return;
        WebView webView = this.bridge.getWebView();
        if (webView == null) return;

        webView.setBackgroundColor(DARK_BG_COLOR);
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        // Prevent Android WebView from ever painting its default grey play-button poster on <video>
        webView.setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
            @Override
            public Bitmap getDefaultVideoPoster() {
                Bitmap poster = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
                poster.eraseColor(VIDEO_POSTER_COLOR);
                return poster;
            }
        });
    }
}

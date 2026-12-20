package com.legacyx.go;

import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

public class MainActivity extends BridgeActivity {
    private static final int DARK_BG_COLOR = Color.parseColor("#050811");
    private static final int VIDEO_POSTER_COLOR = Color.parseColor("#02050b");

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Dark edge-to-edge window background so no white flash ever appears
        getWindow().setBackgroundDrawable(new ColorDrawable(DARK_BG_COLOR));
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }

        applyDarkVideoPoster();
    }

    @Override
    public void onStart() {
        super.onStart();
        applyDarkVideoPoster();
    }

    private void applyDarkVideoPoster() {
        if (this.bridge == null) return;
        WebView webView = this.bridge.getWebView();
        if (webView == null) return;

        webView.setBackgroundColor(DARK_BG_COLOR);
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

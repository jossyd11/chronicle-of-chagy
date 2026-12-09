package app.chronicleofchagy;

import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import app.chronicleofchagy.live.KickLivePlugin;
import com.getcapacitor.BridgeActivity;

/**
 * The game's single activity: landscape (AndroidManifest.xml), fullscreen with the status and
 * navigation bars hidden (a swipe from the edge shows them briefly), and the screen kept on while
 * the game is open. The display cutout keeps the default mode, so in landscape the game is drawn
 * beside a notch, never under it.
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // the app's own plugin: go live on Kick from the phone (live/KickLivePlugin.kt)
        registerPlugin(KickLivePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemBars();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        // the bars come back after a system dialog or the app switcher: hide them again
        if (hasFocus) hideSystemBars();
    }

    private void hideSystemBars() {
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.systemBars());
    }
}

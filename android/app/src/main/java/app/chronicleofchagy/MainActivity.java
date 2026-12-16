package app.chronicleofchagy;

import android.os.Bundle;
import android.os.SystemClock;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.EdgeToEdge;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import app.chronicleofchagy.ads.DtExchangeAdsPlugin;
import app.chronicleofchagy.live.KickLivePlugin;
import app.chronicleofchagy.wallet.SolanaWalletPlugin;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginLoadException;
import com.getcapacitor.PluginManager;
import java.util.ArrayList;
import java.util.List;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.WebViewListener;

/**
 * The game's single activity: landscape (AndroidManifest.xml), fullscreen with the status and
 * navigation bars hidden (a swipe from the edge shows them briefly), and the screen kept on while
 * the game is open. The display cutout keeps the default mode, so in landscape the game is drawn
 * beside a notch, never under it.
 *
 * If the web view's renderer dies (out of memory or a graphics driver fault), Android would
 * otherwise close the whole app; instead the activity is rebuilt, at most twice a minute.
 */
public class MainActivity extends BridgeActivity {

    /** Test builds' start screen: plugin class names to leave out (ignored in release builds). */
    public static final String EXTRA_SKIP_PLUGINS = "skipPlugins";

    private static final long RECOVERY_WINDOW_MS = 60_000;
    private static long firstRecoveryAt = 0;
    private static int recoveries = 0;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        BootHooks.stage("activity: create");
        // the app's own plugin: go live on Kick from the phone (live/KickLivePlugin.kt)
        if (!skipped().contains("KickLivePlugin")) registerPlugin(KickLivePlugin.class);
        // the phone's Solana wallet (Seed Vault on Seeker), message signing only (wallet/SolanaWalletPlugin.kt)
        if (!skipped().contains("SolanaWalletPlugin")) registerPlugin(SolanaWalletPlugin.class);
        // DT Exchange ads, Fire OS build only (ads/DtExchangeAdsPlugin.kt); harmless elsewhere, since
        // only the fireos JS bundle ever calls it
        if (!skipped().contains("DtExchangeAdsPlugin")) registerPlugin(DtExchangeAdsPlugin.class);
        super.onCreate(savedInstanceState);
        BootHooks.stage("activity: bridge ready");
        EdgeToEdge.enable(this);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemBars();
        watchWebView();
        BootHooks.stage("activity: created");
    }

    private List<String> skipped() {
        if (!BootHooks.recording() || getIntent() == null) return new ArrayList<>();
        List<String> s = getIntent().getStringArrayListExtra(EXTRA_SKIP_PLUGINS);
        return s == null ? new ArrayList<>() : s;
    }

    /** Builds the bridge; test builds can leave plugins out to find one that fails on a device. */
    @Override
    protected void load() {
        List<String> skip = skipped();
        if (!skip.isEmpty()) {
            List<Class<? extends Plugin>> keep = new ArrayList<>();
            try {
                for (Class<? extends Plugin> c : new PluginManager(getAssets()).loadPluginClasses()) {
                    if (!skip.contains(c.getSimpleName())) keep.add(c);
                }
            } catch (PluginLoadException ignored) {
                // no plugins listed
            }
            if (!skip.contains("KickLivePlugin")) keep.add(KickLivePlugin.class);
            if (!skip.contains("SolanaWalletPlugin")) keep.add(SolanaWalletPlugin.class);
            if (!skip.contains("DtExchangeAdsPlugin")) keep.add(DtExchangeAdsPlugin.class);
            bridgeBuilder.setPlugins(keep);
            BootHooks.stage("bridge: plugins left out: " + skip);
        }
        BootHooks.stage("bridge: creating (web view + plugins)");
        super.load();
        BootHooks.stage("bridge: created");
    }

    private void watchWebView() {
        if (bridge == null) return;
        bridge.addWebViewListener(
            new WebViewListener() {
                @Override
                public void onPageStarted(WebView webView) {
                    BootHooks.stage("web: page started");
                }

                @Override
                public void onPageLoaded(WebView webView) {
                    BootHooks.stage("web: page loaded");
                }

                @Override
                public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
                    BootHooks.stage("web: renderer gone (crashed=" + detail.didCrash() + ", priority=" + detail.rendererPriorityAtExit() + ")");
                    recoverFromRendererLoss();
                    return true;
                }
            }
        );
        if (BootHooks.recording()) {
            // test builds: keep the game's last console lines for the crash report
            bridge.getWebView().setWebChromeClient(
                new BridgeWebChromeClient(bridge) {
                    @Override
                    public boolean onConsoleMessage(ConsoleMessage m) {
                        BootHooks.console(m.messageLevel() + " " + m.message() + " (" + m.sourceId() + ":" + m.lineNumber() + ")");
                        return super.onConsoleMessage(m);
                    }
                }
            );
        }
    }

    private void recoverFromRendererLoss() {
        long now = SystemClock.elapsedRealtime();
        if (now - firstRecoveryAt > RECOVERY_WINDOW_MS) {
            firstRecoveryAt = now;
            recoveries = 0;
        }
        recoveries++;
        if (recoveries > 2) {
            BootHooks.stage("web: renderer lost again; closing");
            Toast.makeText(this, "The game's graphics stopped on this device. Please reopen the game.", Toast.LENGTH_LONG).show();
            finishAndRemoveTask();
            return;
        }
        Toast.makeText(this, "Restarting the game's graphics…", Toast.LENGTH_SHORT).show();
        recreate();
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

package app.chronicleofchagy.ads

import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.view.Gravity
import com.fyber.inneractive.sdk.external.InneractiveAdManager
import com.fyber.inneractive.sdk.external.InneractiveAdRequest
import com.fyber.inneractive.sdk.external.InneractiveAdSpot
import com.fyber.inneractive.sdk.external.InneractiveAdSpotManager
import com.fyber.inneractive.sdk.external.InneractiveAdViewEventsListener
import com.fyber.inneractive.sdk.external.InneractiveAdViewUnitController
import com.fyber.inneractive.sdk.external.InneractiveErrorCode
import com.fyber.inneractive.sdk.external.InneractiveFullScreenAdRewardedListener
import com.fyber.inneractive.sdk.external.InneractiveFullscreenAdEventsListener
import com.fyber.inneractive.sdk.external.InneractiveFullscreenUnitController
import com.fyber.inneractive.sdk.external.InneractiveUnitController
import com.fyber.inneractive.sdk.external.OnFyberMarketplaceInitializedListener
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * `DtExchangeAds` for the Fire OS build only (src/ui/ads/dtExchangeProvider.ts, docs/FIRE_OS.md):
 * DT Exchange (Digital Turbine, formerly AdColony/Fyber), through the standalone `marketplace-sdk`
 * (android/app/build.gradle), never Google Mobile Ads. Harmless to compile into every build
 * variant (Capacitor links every plugin into every variant); only the `fireos` JS bundle ever
 * calls it, so it stays inert everywhere else.
 *
 * One `InneractiveAdSpot` per format (interstitial, rewarded, banner), reused across loads: DT
 * Exchange's own model is "create a spot, request an ad into it, show or bind it", not a single
 * stateless call per ad the way AdMob's `prepareInterstitial`/`showInterstitial` works, so this
 * wraps that lifecycle to present the same shape the game's JS `AdProvider` expects everywhere
 * else (load/isReady/show, from the DT Exchange Android SDK docs: "Android Ad Formats").
 */
@CapacitorPlugin(name = "DtExchangeAds")
class DtExchangeAdsPlugin : Plugin() {
    private var initialized = false
    private val spots = mutableMapOf<String, InneractiveAdSpot>()
    private var bannerContainer: FrameLayout? = null
    private var bannerSpotId: String? = null

    @PluginMethod
    fun initialize(call: PluginCall) {
        val appId = call.getString("appId")
        if (appId.isNullOrBlank()) return call.reject("Missing DT Exchange app ID.", "BAD_REQUEST")
        if (initialized) return call.resolve(JSObject().apply { put("ok", true) })
        try {
            InneractiveAdManager.initialize(
                activity.applicationContext,
                appId,
                OnFyberMarketplaceInitializedListener { status ->
                    // SUCCESSFULLY is the only state ad requests should follow (DT's own guidance);
                    // any other state is treated as "not ready" rather than retried automatically
                    initialized = status.name == "SUCCESSFULLY"
                    call.resolve(JSObject().apply { put("ok", initialized) })
                },
            )
        } catch (e: Exception) {
            call.resolve(JSObject().apply { put("ok", false) })
        }
    }

    /** One spot per format, created once and reused for every load/show after the first. */
    private fun spotFor(format: String): InneractiveAdSpot {
        spots[format]?.let { return it }
        val spot = InneractiveAdSpotManager.get().createSpot()
        when (format) {
            "banner" -> spot.addUnitController(InneractiveAdViewUnitController())
            else -> {
                val controller = InneractiveFullscreenUnitController()
                spot.addUnitController(controller)
            }
        }
        spots[format] = spot
        return spot
    }

    @PluginMethod
    fun load(call: PluginCall) {
        val format = call.getString("format")
        val placementId = call.getString("placementId")
        if (format.isNullOrEmpty() || placementId.isNullOrEmpty()) return call.reject("Missing format or placementId.", "BAD_REQUEST")
        if (!initialized) return call.reject("DT Exchange is not initialised.", "NOT_READY")
        val spot = spotFor(format)
        spot.setRequestListener(object : InneractiveAdSpot.RequestListener {
            override fun onInneractiveSuccessfulAdRequest(adSpot: InneractiveAdSpot) {
                if (format == "rewarded") {
                    val controller = adSpot.selectedUnitController as? InneractiveFullscreenUnitController
                    controller?.eventsListener = rewardedEvents(adSpot)
                }
                call.resolve()
            }
            override fun onInneractiveFailedAdRequest(adSpot: InneractiveAdSpot, errorCode: InneractiveErrorCode) {
                call.reject("No ad: ${errorCode.name}", "NO_FILL")
            }
        })
        spot.requestAd(InneractiveAdRequest(placementId))
    }

    @PluginMethod
    fun isReady(call: PluginCall) {
        val format = call.getString("format") ?: return call.reject("Missing format.", "BAD_REQUEST")
        call.resolve(JSObject().apply { put("ready", spots[format]?.isReady == true) })
    }

    /** Only a reward callback before the ad closes counts as `completed`; anything else is `skipped`, `unavailable` or `error`. */
    private fun rewardedEvents(spot: InneractiveAdSpot): InneractiveFullscreenAdEventsListener {
        return object : InneractiveFullscreenAdEventsListener {
            override fun onAdImpression(s: InneractiveAdSpot) {}
            override fun onAdClicked(s: InneractiveAdSpot) {}
            override fun onAdWillOpenExternalApp(s: InneractiveAdSpot) {}
            override fun onAdEnteredErrorState(s: InneractiveAdSpot, error: InneractiveUnitController.AdDisplayError) {
                pendingShow?.let { it(JSObject().apply { put("result", "error") }) }
                pendingShow = null
            }
            override fun onAdWillCloseInternalBrowser(s: InneractiveAdSpot) {}
            override fun onAdDismissed(s: InneractiveAdSpot) {
                val earned = rewardedEarned.remove(s) == true
                pendingShow?.let { it(JSObject().apply { put("result", if (earned) "completed" else "skipped") }) }
                pendingShow = null
            }
        }
    }

    private val rewardedEarned = mutableMapOf<InneractiveAdSpot, Boolean>()
    /** Resolves the in-flight `show` call once the ad closes (set just before `controller.show`, cleared on dismiss/error). */
    private var pendingShow: ((JSObject) -> Unit)? = null

    @PluginMethod
    fun show(call: PluginCall) {
        val format = call.getString("format") ?: return call.reject("Missing format.", "BAD_REQUEST")
        val spot = spots[format]
        if (spot == null || !spot.isReady) return call.resolve(JSObject().apply { put("result", "unavailable") })
        val controller = spot.selectedUnitController as? InneractiveFullscreenUnitController
            ?: return call.resolve(JSObject().apply { put("result", "unavailable") })
        if (pendingShow != null) return call.reject("Another ad is already showing.", "BUSY")
        if (format == "rewarded") {
            rewardedEarned[spot] = false
            controller.setRewardedListener(InneractiveFullScreenAdRewardedListener { rewardedEarned[spot] = true })
        } else {
            controller.eventsListener = object : InneractiveFullscreenAdEventsListener {
                override fun onAdImpression(s: InneractiveAdSpot) {}
                override fun onAdClicked(s: InneractiveAdSpot) {}
                override fun onAdWillOpenExternalApp(s: InneractiveAdSpot) {}
                override fun onAdEnteredErrorState(s: InneractiveAdSpot, error: InneractiveUnitController.AdDisplayError) {
                    pendingShow?.let { it(JSObject().apply { put("result", "error") }) }
                    pendingShow = null
                }
                override fun onAdWillCloseInternalBrowser(s: InneractiveAdSpot) {}
                override fun onAdDismissed(s: InneractiveAdSpot) {
                    pendingShow?.let { it(JSObject().apply { put("result", "completed") }) }
                    pendingShow = null
                }
            }
        }
        pendingShow = { result -> call.resolve(result) }
        activity.runOnUiThread { controller.show(activity) }
    }

    @PluginMethod
    fun showBanner(call: PluginCall) {
        val placementId = call.getString("placementId")
        if (placementId.isNullOrEmpty()) return call.reject("Missing placementId.", "BAD_REQUEST")
        if (!initialized) return call.resolve(JSObject().apply { put("shown", false) })
        val spot = spotFor("banner")
        bannerSpotId = placementId
        spot.setRequestListener(object : InneractiveAdSpot.RequestListener {
            override fun onInneractiveSuccessfulAdRequest(adSpot: InneractiveAdSpot) {
                activity.runOnUiThread {
                    val controller = adSpot.selectedUnitController as? InneractiveAdViewUnitController ?: return@runOnUiThread
                    val container = bannerContainer ?: makeBannerContainer().also { bannerContainer = it }
                    controller.bindView(container)
                    call.resolve(JSObject().apply { put("shown", true) })
                }
            }
            override fun onInneractiveFailedAdRequest(adSpot: InneractiveAdSpot, errorCode: InneractiveErrorCode) {
                call.resolve(JSObject().apply { put("shown", false) })
            }
        })
        spot.requestAd(InneractiveAdRequest(placementId))
    }

    /** A bottom-anchored container added straight to the activity's own content view (no layout.xml: the game's UI is a single WebView). */
    private fun makeBannerContainer(): FrameLayout {
        val container = FrameLayout(activity)
        val params = FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL)
        activity.runOnUiThread { (activity.findViewById<ViewGroup>(android.R.id.content)).addView(container, params) }
        return container
    }

    @PluginMethod
    fun hideBanner(call: PluginCall) {
        activity.runOnUiThread { bannerContainer?.removeAllViews() }
        call.resolve()
    }
}

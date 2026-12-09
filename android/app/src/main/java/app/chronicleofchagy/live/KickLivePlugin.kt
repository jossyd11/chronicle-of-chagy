package app.chronicleofchagy.live

import android.Manifest
import android.app.Activity
import android.content.Context
import android.media.projection.MediaProjectionManager
import android.os.Build
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

/**
 * `KickLive` for the game (src/ui/stream/nativeLive.ts): go live on Kick from the phone.
 * start() asks for the microphone (if wanted) and for Android's screen-capture consent, then
 * hands over to KickLiveService. The stream URI (ingest address + key) comes from the game's
 * server for this one call and is never stored by the app.
 */
@CapacitorPlugin(
    name = "KickLive",
    permissions = [Permission(strings = [Manifest.permission.RECORD_AUDIO], alias = "microphone")],
)
class KickLivePlugin : Plugin() {
    override fun load() {
        KickLiveBus.listener = { s -> notifyListeners("state", s.toJs()) }
    }

    override fun handleOnDestroy() {
        KickLiveBus.listener = null
        super.handleOnDestroy()
    }

    @PluginMethod
    fun isSupported(call: PluginCall) {
        val ok = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
        call.resolve(JSObject().apply {
            put("supported", ok)
            if (!ok) put("reason", "Streaming from the phone needs Android 10 or newer. Use the web version on a computer with OBS instead.")
        })
    }

    @PluginMethod
    fun status(call: PluginCall) {
        call.resolve(KickLiveBus.status.toJs())
    }

    @PluginMethod
    fun start(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return call.reject("Streaming from the phone needs Android 10 or newer.")
        val uri = call.getString("uri")
        if (uri == null || !(uri.startsWith("rtmps://") || uri.startsWith("rtmp://"))) return call.reject("Kick returned an unexpected stream address.")
        val state = KickLiveBus.status.state
        if (state == "live" || state == "starting" || state == "reconnecting") return call.reject("Already live.")
        val wantsSound = (call.getBoolean("mic") ?: true) || (call.getBoolean("gameAudio") ?: true)
        if (wantsSound && getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "onMicrophone")
            return
        }
        askForCapture(call)
    }

    @PermissionCallback
    private fun onMicrophone(call: PluginCall) {
        // without the microphone permission the stream still runs, silently
        askForCapture(call)
    }

    private fun askForCapture(call: PluginCall) {
        val mpm = context.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        startActivityForResult(call, mpm.createScreenCaptureIntent(), "onCapture")
    }

    @ActivityCallback
    private fun onCapture(call: PluginCall, result: ActivityResult) {
        val data = result.data
        if (result.resultCode != Activity.RESULT_OK || data == null) return call.reject("Screen capture was not allowed, so the stream did not start.")
        KickLiveService.start(
            context,
            data,
            mapOf(
                "uri" to call.getString("uri")!!,
                "width" to (call.getInt("width") ?: 1920),
                "height" to (call.getInt("height") ?: 1080),
                "fps" to (call.getInt("fps") ?: 60),
                "kbps" to (call.getInt("videoKbps") ?: 6000),
                "mic" to (call.getBoolean("mic") ?: true),
                "gameAudio" to (call.getBoolean("gameAudio") ?: true),
                "overlay" to call.getString("overlayUrl")?.takeIf { KickLimits.isOverlayUrl(it) },
            ).filterValues { it != null }.mapValues { it.value!! },
        )
        call.resolve()
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        KickLiveService.stop(context)
        call.resolve()
    }
}

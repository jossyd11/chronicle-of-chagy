package app.chronicleofchagy.live

import com.getcapacitor.JSObject

/**
 * The direct Kick stream's state, shared by the capture service and the JavaScript plugin.
 * Mirrors `NativeLiveStatus` in src/ui/stream/nativeLive.ts.
 */
data class KickLiveStatus(
    val state: String = "idle",
    val message: String? = null,
    val sendKbps: Int = 0,
    val targetKbps: Int = 0,
    val queuedBytes: Long = 0,
    val durationMs: Long = 0,
    val width: Int = 0,
    val height: Int = 0,
    val fps: Int = 0,
    /** The encoder settings in use, e.g. "H.264 High 4.2 · CBR · 60 fps". */
    val detail: String? = null,
    /** The stream overlay is drawn into the video. */
    val overlay: Boolean = false,
    /** The streamer is outside the game: the stream shows the YAWA ZONE card, with the sound muted. */
    val privacy: Boolean = false,
) {
    fun toJs(): JSObject =
        JSObject().apply {
            put("state", state)
            message?.let { put("message", it) }
            put("sendKbps", sendKbps)
            put("targetKbps", targetKbps)
            put("queuedBytes", queuedBytes)
            put("durationMs", durationMs)
            put("width", width)
            put("height", height)
            put("fps", fps)
            detail?.let { put("detail", it) }
            put("overlay", overlay)
            put("privacy", privacy)
        }
}

object KickLiveBus {
    @Volatile var status: KickLiveStatus = KickLiveStatus()
        private set

    @Volatile var listener: ((KickLiveStatus) -> Unit)? = null

    fun post(s: KickLiveStatus) {
        status = s
        listener?.invoke(s)
    }
}

/** Kick's ingest limits, enforced again on the device (the web side already clamps them). */
object KickLimits {
    const val MAX_VIDEO_KBPS = 8000
    const val MAX_LONG_SIDE = 1920
    const val MAX_SHORT_SIDE = 1080
    const val MAX_FPS = 60
    const val KEYFRAME_SEC = 2
    const val AUDIO_KBPS = 160
    const val SAMPLE_RATE = 48_000
    /** Stream overlay redraws per second: smooth enough for its fades, light on the game's main thread. */
    const val OVERLAY_FPS = 8

    /** Only the game's own overlay page, over HTTPS. */
    fun isOverlayUrl(url: String): Boolean =
        runCatching {
            val u = java.net.URI(url)
            u.scheme == "https" && !u.host.isNullOrBlank() && u.path == "/overlay.html" && u.rawQuery?.contains("key=") == true
        }.getOrDefault(false)

    /** Fits a captured screen inside the requested size (long side to long side), even numbers. */
    fun fit(screenW: Int, screenH: Int, wantLong: Int, wantShort: Int): Pair<Int, Int> {
        val long = minOf(wantLong, MAX_LONG_SIDE).toDouble()
        val short = minOf(wantShort, MAX_SHORT_SIDE).toDouble()
        val landscape = screenW >= screenH
        val sw = screenW.toDouble().coerceAtLeast(2.0)
        val sh = screenH.toDouble().coerceAtLeast(2.0)
        val scale = if (landscape) minOf(1.0, long / sw, short / sh) else minOf(1.0, short / sw, long / sh)
        val even = { v: Double -> maxOf(2, (v.toInt() / 2) * 2) }
        return even(sw * scale) to even(sh * scale)
    }
}

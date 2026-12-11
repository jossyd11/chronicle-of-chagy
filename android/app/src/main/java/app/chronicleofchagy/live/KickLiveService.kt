package app.chronicleofchagy.live

import android.Manifest
import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.Point
import android.graphics.Rect
import android.hardware.display.DisplayManager
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.Display
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import app.chronicleofchagy.MainActivity
import app.chronicleofchagy.R
import com.haishinkit.codec.CodecOption
import com.haishinkit.graphics.VideoGravity
import com.haishinkit.media.MediaMixer
import com.haishinkit.media.source.AudioRecordSource
import com.haishinkit.media.source.MediaProjectionAudioSource
import com.haishinkit.media.source.MediaProjectionSource
import com.haishinkit.rtmp.RtmpStreamSessionFactory
import com.haishinkit.media.source.AudioSource
import com.haishinkit.screen.ImageScreenObject
import com.haishinkit.screen.WebViewScreenObject
import com.haishinkit.stream.StreamSession
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Streams the game straight to Kick: the screen (MediaProjection), the game's own sound
 * (playback capture) and the microphone, mixed by HaishinKit, encoded as H.264 (CBR target,
 * 2-second keyframes) and AAC 160 kbps 48 kHz stereo, published over RTMPS.
 *
 * Runs as a foreground service (Android requires it for screen capture) with an ongoing
 * notification and an END STREAM action. When the network can't keep up, the bitrate steps down
 * (never below 40% of the chosen quality) and climbs back once the send queue drains. A dropped
 * connection is retried five times.
 */
class KickLiveService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    /** Not cancelled with the service, so closing the stream always finishes. */
    private val cleanup = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var mixer: MediaMixer? = null
    private var session: StreamSession? = null
    private var monitor: Job? = null
    private var startedAt = 0L
    private var targetKbps = 0
    private var presetKbps = 0
    private var size = 0 to 0
    private var stopping = false
    private var outFps = 0
    private var detail: String? = null
    private var overlayUrl: String? = null
    private var overlay: WebViewScreenObject? = null
    private var projection: MediaProjection? = null
    /** The YAWA ZONE "be right back" card, over the capture while the streamer is outside the game. */
    private var cover: ImageScreenObject? = null
    private val sound = mutableListOf<AudioSource>()
    @Volatile private var hidden = false

    /**
     * Android can end screen sharing on its own: the player taps "Stop sharing" in the status bar chip or
     * the quick settings tile, or the system revokes it. HaishinKit's own callback ignores that, so the
     * stream would keep sending a frozen picture while the game says LIVE. This ends it properly.
     */
    private val projectionStopped = object : MediaProjection.Callback() {
        override fun onStop() {
            if (!stopping) stopStream("stopped", "Screen sharing was stopped, so the stream ended.")
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopStream("stopped", null)
            return START_NOT_STICKY
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            KickLiveBus.post(KickLiveStatus(state = "error", message = "Streaming from the phone needs Android 10 or newer."))
            stopSelf()
            return START_NOT_STICKY
        }
        val resultData: Intent? = if (Build.VERSION.SDK_INT >= 33) intent?.getParcelableExtra(EXTRA_PROJECTION, Intent::class.java) else @Suppress("DEPRECATION") intent?.getParcelableExtra(EXTRA_PROJECTION)
        val uri = intent?.getStringExtra(EXTRA_URI)
        if (resultData == null || uri.isNullOrBlank()) {
            stopSelf()
            return START_NOT_STICKY
        }
        val mic = intent.getBooleanExtra(EXTRA_MIC, true) && ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        val gameAudio = intent.getBooleanExtra(EXTRA_GAME_AUDIO, true) && ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        presetKbps = intent.getIntExtra(EXTRA_KBPS, 6000).coerceIn(500, KickLimits.MAX_VIDEO_KBPS)
        targetKbps = presetKbps
        val fps = intent.getIntExtra(EXTRA_FPS, 60).coerceIn(15, KickLimits.MAX_FPS)
        val wantW = intent.getIntExtra(EXTRA_WIDTH, 1920)
        val wantH = intent.getIntExtra(EXTRA_HEIGHT, 1080)
        overlayUrl = intent.getStringExtra(EXTRA_OVERLAY)?.takeIf { KickLimits.isOverlayUrl(it) }
        outFps = fps
        detail = null

        // foreground first, with the right type: required before the projection is used (Android 14+)
        val types = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION or (if (mic && Build.VERSION.SDK_INT >= 30) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0)
        startForeground(NOTIFICATION_ID, notification(), types)
        stopping = false
        KickLiveBus.post(KickLiveStatus(state = "starting", targetKbps = targetKbps, fps = fps))

        scope.launch {
            try {
                val projection = (getSystemService(MEDIA_PROJECTION_SERVICE) as MediaProjectionManager).getMediaProjection(Activity.RESULT_OK, resultData)
                    ?: return@launch fail("Android did not allow screen capture.")
                // registered before any capture starts (Android 14+ requires a callback before the virtual display)
                projection.registerCallback(projectionStopped, Handler(Looper.getMainLooper()))
                this@KickLiveService.projection = projection
                StreamSession.Builder.registerFactory(RtmpStreamSessionFactory)
                val s = StreamSession.Builder(applicationContext, Uri.parse(uri)).setMode(StreamSession.Mode.PUBLISH).build()
                val m = MediaMixer(applicationContext)
                session = s
                mixer = m
                s.stream.audioSetting.apply {
                    sampleRate = KickLimits.SAMPLE_RATE
                    bitRate = KickLimits.AUDIO_KBPS * 1000
                }
                m.registerOutput(s.stream)
                sound.clear()
                if (mic) {
                    val a = AudioRecordSource(applicationContext).apply { sampleRate = KickLimits.SAMPLE_RATE }
                    m.attachAudio(0, a).onSuccess { sound.add(a) }.onFailure { Log.w(TAG, "microphone unavailable", it) }
                }
                if (gameAudio) {
                    // this captures every app's sound that allows it, not only the game's: muted while covered
                    val a = MediaProjectionAudioSource(applicationContext, projection)
                    m.attachAudio(1, a).onSuccess { sound.add(a) }.onFailure { Log.w(TAG, "game sound capture unavailable", it) }
                }
                // The capture is the screen as it is now (the game runs sideways). Its size is
                // measured here: the source only learns it once the mixer runs, and an unknown
                // size would make a 2 × 2 pixel stream.
                val (sw, sh) = displaySize()
                val source = MediaProjectionSource(applicationContext, projection).apply {
                    // the game holds one orientation; turning the picture on resize would put it on its side
                    isRotatesWithContent = false
                }
                m.attachVideo(0, source).getOrElse { return@launch fail("Screen capture could not start.") }
                size = KickLimits.fit(sw, sh, maxOf(wantW, wantH), minOf(wantW, wantH))
                val plan = EncoderPlan.plan(size.first, size.second, fps)
                outFps = plan.fps
                detail = plan.label
                // compose at the output size: the screen is scaled once, on the GPU, into the encoder
                m.screen.frame = Rect(0, 0, size.first, size.second)
                s.stream.videoSetting.apply {
                    profileLevel = plan.profileLevel
                    width = size.first
                    height = size.second
                    frameRate = plan.fps
                    bitRate = targetKbps * 1000
                    IFrameInterval = KickLimits.KEYFRAME_SEC
                    videoGravity = VideoGravity.RESIZE_ASPECT
                    options = buildList {
                        if (plan.cbr) add(CodecOption(MediaFormat.KEY_BITRATE_MODE, MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_CBR))
                        // real-time priority, and no B-frames (lowest latency, what RTMP ingest expects)
                        add(CodecOption(MediaFormat.KEY_PRIORITY, 0))
                        add(CodecOption(MediaFormat.KEY_MAX_B_FRAMES, 0))
                    }
                }
                // under the overlay: alerts stay on screen, the phone's screen never does
                addCover(m)
                overlayUrl?.let { url -> addOverlay(m, url) }
                m.startRunning()
                connectWithRetry(s)
            } catch (t: Throwable) {
                Log.e(TAG, "stream failed", t)
                fail("The stream stopped: ${t.message ?: "unknown error"}")
            }
        }
        return START_NOT_STICKY
    }

    private suspend fun connectWithRetry(s: StreamSession) {
        var attempt = 0
        while (scope.isActive && !stopping) {
            val r = s.connect()
            if (r.isSuccess) {
                if (startedAt == 0L) startedAt = SystemClock.elapsedRealtime()
                post("live")
                watch(s)
                return
            }
            attempt += 1
            if (attempt > MAX_RETRIES) return fail("Could not connect to Kick. Check your internet connection and try again.")
            post("reconnecting", "Connecting to Kick… (try $attempt of $MAX_RETRIES)")
            delay(2000L * attempt)
        }
    }

    /** Every 2 s: report health, adapt the bitrate to the send queue, reconnect when dropped. */
    private fun watch(s: StreamSession) {
        monitor?.cancel()
        monitor = scope.launch {
            var calm = 0
            var lastQueued = 0L
            while (isActive && !stopping) {
                delay(2000)
                if (s.readyState.value == StreamSession.ReadyState.CLOSED) {
                    post("reconnecting", "Connection lost. Reconnecting…")
                    connectWithRetry(s)
                    return@launch
                }
                val st = s.getStatistics(resetInterval = true)
                val queued = st?.queuedSendBytes ?: 0L
                val sendKbps = ((st?.sendBitrate ?: 0.0) / 1000).toInt()
                val oneSecond = targetKbps * 1000L / 8
                if (queued > oneSecond && queued >= lastQueued) {
                    // the network is behind by over a second of video: step down 20%
                    targetKbps = maxOf((presetKbps * 0.4).toInt(), (targetKbps * 0.8).toInt())
                    s.stream.videoSetting.bitRate = targetKbps * 1000
                    calm = 0
                } else if (queued < oneSecond / 10) {
                    calm += 1
                    if (calm >= 3 && targetKbps < presetKbps) {
                        targetKbps = minOf(presetKbps, (targetKbps * 1.1).toInt() + 100)
                        s.stream.videoSetting.bitRate = targetKbps * 1000
                        calm = 0
                    }
                }
                lastQueued = queued
                post("live", null, sendKbps, queued)
            }
        }
    }

    /** The whole screen in pixels, as the capture's virtual display sees it. */
    private fun displaySize(): Pair<Int, Int> {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val b = (applicationContext.getSystemService(WINDOW_SERVICE) as WindowManager).currentWindowMetrics.bounds
            if (b.width() > 0 && b.height() > 0) return b.width() to b.height()
        }
        val p = Point()
        @Suppress("DEPRECATION")
        (getSystemService(DISPLAY_SERVICE) as DisplayManager).getDisplay(Display.DEFAULT_DISPLAY)?.getRealSize(p)
        return if (p.x > 0 && p.y > 0) p.x to p.y else 1920 to 1080
    }

    /**
     * The YAWA ZONE stream overlay (alerts and the play card), drawn into the video only: viewers
     * see it, the player's screen stays clean. A transparent web page, redrawn a few times a
     * second, at the output size.
     */
    private fun addOverlay(m: MediaMixer, url: String) {
        runCatching {
            val o = WebViewScreenObject(applicationContext).apply {
                frame = Rect(0, 0, size.first, size.second)
                frameRate = KickLimits.OVERLAY_FPS
                this.url = url
            }
            m.screen.addChild(o)
            overlay = o
        }.onFailure { Log.w(TAG, "stream overlay unavailable", it) }
    }

    /** Puts the card over the capture (on the main thread) and follows [StreamPrivacy] while live. */
    private fun addCover(m: MediaMixer) {
        val card = runCatching { PrivacyCard.draw(applicationContext, size.first, size.second) }
            .onFailure { Log.w(TAG, "privacy card could not be drawn; a plain one is used", it) }
            .getOrElse { android.graphics.Bitmap.createBitmap(size.first.coerceAtLeast(2), size.second.coerceAtLeast(2), android.graphics.Bitmap.Config.ARGB_8888).apply { eraseColor(0xFF03060A.toInt()) } }
        val o = ImageScreenObject().apply {
            frame = Rect(0, 0, size.first, size.second)
            bitmap = card
        }
        m.screen.addChild(o)
        cover = o
        StreamPrivacy.listener = { covered -> applyPrivacy(covered) }
        applyPrivacy(StreamPrivacy.covered())
    }

    private fun applyPrivacy(covered: Boolean) {
        val o = cover ?: return
        o.isVisible = covered
        for (a in sound) runCatching { a.isMuted = covered }
        if (hidden != covered) {
            hidden = covered
            if (KickLiveBus.status.state == "live") post("live", null, KickLiveBus.status.sendKbps, KickLiveBus.status.queuedBytes)
        }
    }

    private fun post(state: String, message: String? = null, sendKbps: Int = 0, queued: Long = 0) {
        KickLiveBus.post(
            KickLiveStatus(
                state = state,
                message = message,
                sendKbps = sendKbps,
                targetKbps = targetKbps,
                queuedBytes = queued,
                durationMs = if (startedAt > 0) SystemClock.elapsedRealtime() - startedAt else 0,
                width = size.first,
                height = size.second,
                fps = outFps,
                detail = detail,
                overlay = overlay != null,
                privacy = hidden,
            ),
        )
    }

    private fun fail(message: String) {
        stopStream("error", message)
    }

    private fun stopStream(state: String, message: String?) {
        if (stopping) return
        stopping = true
        monitor?.cancel()
        val s = session
        val m = mixer
        val o = overlay
        StreamPrivacy.listener = null
        cover = null
        sound.clear()
        hidden = false
        val p = projection
        projection = null
        runCatching { p?.unregisterCallback(projectionStopped) }
        session = null
        mixer = null
        overlay = null
        // the overlay's page lives on the main thread; stop() releases it there
        runCatching { o?.stop() }
        cleanup.launch {
            runCatching { s?.close() }
            runCatching { m?.attachAudio(0, null) }
            runCatching { m?.attachAudio(1, null) }
            runCatching { m?.attachVideo(0, null) }
            runCatching { s?.let { m?.unregisterOutput(it.stream) } }
            runCatching { s?.stream?.dispose() }
            runCatching { m?.stopRunning() }
            runCatching { m?.dispose() }
            // the token is single use (Android 14+): release it, a new stream asks again
            runCatching { p?.stop() }
        }
        startedAt = 0L
        KickLiveBus.post(KickLiveStatus(state = state, message = message))
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        stopStream(if (KickLiveBus.status.state == "error") "error" else "stopped", KickLiveBus.status.message)
        scope.cancel()
        super.onDestroy()
    }

    private fun notification(): Notification {
        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        if (nm.getNotificationChannel(CHANNEL_ID) == null) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "Live on Kick", NotificationManager.IMPORTANCE_LOW).apply {
                    description = "Shown while YAWA ZONE GENESIS streams to Kick"
                    setSound(null, null)
                },
            )
        }
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)
        val stop = PendingIntent.getService(this, 1, Intent(this, KickLiveService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE)
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("LIVE on Kick · YAWA ZONE GENESIS")
            .setContentText("Your game is streaming. Tap to return.")
            .setOngoing(true)
            .setContentIntent(open)
            .addAction(0, "END STREAM", stop)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build()
    }

    companion object {
        private const val TAG = "KickLive"
        private const val CHANNEL_ID = "kick_live"
        private const val NOTIFICATION_ID = 4455
        private const val MAX_RETRIES = 5
        const val ACTION_STOP = "app.chronicleofchagy.live.STOP"
        const val EXTRA_PROJECTION = "projection"
        const val EXTRA_URI = "uri"
        const val EXTRA_WIDTH = "width"
        const val EXTRA_HEIGHT = "height"
        const val EXTRA_FPS = "fps"
        const val EXTRA_KBPS = "kbps"
        const val EXTRA_MIC = "mic"
        const val EXTRA_GAME_AUDIO = "gameAudio"
        const val EXTRA_OVERLAY = "overlay"

        fun start(context: Context, projection: Intent, opts: Map<String, Any>) {
            val i = Intent(context, KickLiveService::class.java).apply {
                putExtra(EXTRA_PROJECTION, projection)
                putExtra(EXTRA_URI, opts["uri"] as String)
                putExtra(EXTRA_WIDTH, opts["width"] as Int)
                putExtra(EXTRA_HEIGHT, opts["height"] as Int)
                putExtra(EXTRA_FPS, opts["fps"] as Int)
                putExtra(EXTRA_KBPS, opts["kbps"] as Int)
                putExtra(EXTRA_MIC, opts["mic"] as Boolean)
                putExtra(EXTRA_GAME_AUDIO, opts["gameAudio"] as Boolean)
                (opts["overlay"] as? String)?.let { putExtra(EXTRA_OVERLAY, it) }
            }
            ContextCompat.startForegroundService(context, i)
        }

        fun stop(context: Context) {
            context.startService(Intent(context, KickLiveService::class.java).setAction(ACTION_STOP))
        }
    }
}

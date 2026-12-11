package app.chronicleofchagy.live

import android.os.Handler
import android.os.Looper
import android.os.SystemClock

/**
 * Whether the stream must hide the phone's screen. While the game is live on Kick, viewers must only
 * ever see the game: when the streamer leaves it (home, the app switcher, another app, the
 * notification shade, a system dialog, the lock screen), the stream shows the YAWA ZONE "be right
 * back" card instead of the capture, and the captured sound is muted.
 *
 * The cover goes up at once, and comes down only after the game has been in front and focused for
 * [RELEASE_MS], so the return animation (which can still show the other app) is not streamed.
 */
class PrivacyGate(private val releaseMs: Long = RELEASE_MS) {
    private var resumed = true
    private var focused = true
    private var clearSince = 0L

    fun update(resumed: Boolean, focused: Boolean, now: Long) {
        val wasClear = this.resumed && this.focused
        this.resumed = resumed
        this.focused = focused
        if (resumed && focused && !wasClear) clearSince = now
    }

    /** True while the screen must not be streamed. */
    fun covered(now: Long): Boolean = !(resumed && focused) || now - clearSince < releaseMs

    /** When to look again for the cover to come down (ms from now), or null if nothing is pending. */
    fun recheckIn(now: Long): Long? = if (resumed && focused && now - clearSince < releaseMs) releaseMs - (now - clearSince) else null

    companion object {
        const val RELEASE_MS = 600L
    }
}

/** The activity reports whether the game is in front; the stream service listens while it is live. */
object StreamPrivacy {
    private val gate = PrivacyGate()
    private val main = Handler(Looper.getMainLooper())
    @Volatile private var resumed = true
    @Volatile private var focused = true

    /** Called on the main thread with the current answer. */
    @Volatile var listener: ((Boolean) -> Unit)? = null

    fun activity(resumed: Boolean) {
        this.resumed = resumed
        changed()
    }

    fun focus(focused: Boolean) {
        this.focused = focused
        changed()
    }

    fun covered(): Boolean = gate.covered(SystemClock.elapsedRealtime())

    private val recheck = Runnable { notifyNow() }

    private fun changed() {
        gate.update(resumed, focused, SystemClock.elapsedRealtime())
        notifyNow()
    }

    private fun notifyNow() {
        val now = SystemClock.elapsedRealtime()
        main.removeCallbacks(recheck)
        gate.recheckIn(now)?.let { main.postDelayed(recheck, it) }
        val l = listener ?: return
        val c = gate.covered(now)
        if (Looper.myLooper() == Looper.getMainLooper()) l(c) else main.post { l(c) }
    }
}

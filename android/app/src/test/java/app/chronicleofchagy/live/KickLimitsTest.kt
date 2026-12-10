package app.chronicleofchagy.live

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Kick's ingest limits as the phone applies them (docs/KICK.md, "Android app"). */
class KickLimitsTest {
    @Test
    fun fitsAWidePhoneInside1080pKeepingItsShape() {
        // a 20:9 phone held sideways: long side to long side, native aspect, even numbers
        assertEquals(1920 to 864, KickLimits.fit(2400, 1080, 1920, 1080))
        // a taller 2670 x 1200 screen sideways
        val (w, h) = KickLimits.fit(2670, 1200, 1920, 1080)
        assertTrue(w <= 1920 && h <= 1080 && w % 2 == 0 && h % 2 == 0)
        assertEquals(2670.0 / 1200.0, w.toDouble() / h, 0.01)
    }

    @Test
    fun neverUpscalesAndNeverExceedsKick() {
        assertEquals(1280 to 720, KickLimits.fit(1280, 720, 1920, 1080))
        assertEquals(1920 to 1080, KickLimits.fit(3840, 2160, 4000, 4000))
        val (w, h) = KickLimits.fit(1, 1, 1920, 1080)
        assertTrue(w >= 2 && h >= 2)
    }

    @Test
    fun keepsAPortraitCaptureUpright() {
        val (w, h) = KickLimits.fit(1080, 2400, 1920, 1080)
        assertTrue(h > w && h <= 1920 && w <= 1080)
    }

    @Test
    fun drawsOnlyTheGamesOwnOverlayOverHttps() {
        assertTrue(KickLimits.isOverlayUrl("https://yawazoneera.netlify.app/overlay.html?key=abc&layout=phone"))
        assertFalse(KickLimits.isOverlayUrl("http://yawazoneera.netlify.app/overlay.html?key=abc"))
        assertFalse(KickLimits.isOverlayUrl("https://yawazoneera.netlify.app/evil.html?key=abc"))
        assertFalse(KickLimits.isOverlayUrl("https://yawazoneera.netlify.app/overlay.html"))
        assertFalse(KickLimits.isOverlayUrl("javascript:alert(1)"))
        assertFalse(KickLimits.isOverlayUrl("not a url"))
    }

    @Test
    fun staysWithinKicksLimits() {
        assertTrue(KickLimits.MAX_VIDEO_KBPS <= 8000)
        assertTrue(KickLimits.MAX_FPS <= 60)
        assertEquals(2, KickLimits.KEYFRAME_SEC)
        assertEquals(48_000, KickLimits.SAMPLE_RATE)
    }
}

package app.chronicleofchagy.live

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The stream hides the screen whenever the game is not in front (StreamPrivacy.kt). */
class PrivacyGateTest {
    @Test
    fun showsTheGameWhileItIsInFrontAndFocused() {
        val g = PrivacyGate(600)
        g.update(resumed = true, focused = true, now = 0)
        assertFalse(g.covered(1_000))
    }

    @Test
    fun coversAtOnceWhenTheStreamerLeavesOrSomethingCoversTheGame() {
        val g = PrivacyGate(600)
        g.update(true, true, 0)
        g.update(resumed = false, focused = true, now = 1_000) // home, recents, another app, lock screen
        assertTrue(g.covered(1_000))
        g.update(true, true, 2_000)
        g.update(resumed = true, focused = false, now = 5_000) // notification shade, a system dialog
        assertTrue(g.covered(5_000))
    }

    @Test
    fun staysCoveredThroughTheReturnAnimation() {
        val g = PrivacyGate(600)
        g.update(false, false, 0)
        g.update(true, false, 100)
        assertTrue(g.covered(500))
        g.update(true, true, 1_000)
        assertTrue(g.covered(1_000))
        assertTrue(g.covered(1_599))
        assertEquals(300L, g.recheckIn(1_300))
        assertFalse(g.covered(1_600))
        assertNull(g.recheckIn(1_700))
    }

    @Test
    fun aShortTripOutStillRestartsTheWait() {
        val g = PrivacyGate(600)
        g.update(true, true, 0)
        g.update(true, false, 10_000)
        g.update(true, true, 10_050)
        assertTrue(g.covered(10_400))
        assertFalse(g.covered(10_650))
    }
}

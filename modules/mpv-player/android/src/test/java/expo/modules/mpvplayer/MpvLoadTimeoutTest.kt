package expo.modules.mpvplayer

import android.os.Looper
import expo.modules.mpvplayer.nativeplayer.engine.VideoLoadConfig
import java.time.Duration
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf

// The load timer waits 90 seconds and holds the renderer, and with it the closed player's activity.
// Without mpv's native library load() still arms it.
@RunWith(RobolectricTestRunner::class)
class MpvLoadTimeoutTest {
    private val main = shadowOf(Looper.getMainLooper())
    private val renderer = MPVLayerRenderer(RuntimeEnvironment.getApplication())

    private fun load(url: String) {
        renderer.load(VideoLoadConfig(url = url))
        main.idle()
    }

    @Test
    fun aClosedPlayerLeavesNoTimerBehind() {
        load("https://server/stream")
        assertEquals(Duration.ofSeconds(90), main.nextScheduledTaskTime.minus(now()))

        renderer.stop()

        assertEquals(Duration.ZERO, main.nextScheduledTaskTime)
    }

    @Test
    fun aNewLoadReplacesTheTimerOfTheOneBefore() {
        load("https://server/first")
        main.idleFor(Duration.ofSeconds(30))

        load("https://server/second")

        assertEquals(Duration.ofSeconds(90), main.nextScheduledTaskTime.minus(now()))
    }

    private fun now() = Duration.ofMillis(android.os.SystemClock.uptimeMillis())
}

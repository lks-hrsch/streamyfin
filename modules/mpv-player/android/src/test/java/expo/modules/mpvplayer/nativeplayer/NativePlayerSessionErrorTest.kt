package expo.modules.mpvplayer.nativeplayer

import android.app.Activity
import android.view.WindowManager
import expo.modules.mpvplayer.nativeplayer.engine.RecordingLocalEngine
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** What a session does behind its error card. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class NativePlayerSessionErrorTest {
    private val engine = RecordingLocalEngine()
    private val activity = Robolectric.buildActivity(Activity::class.java).setup().get()

    // As present() leaves it once the engine started, without the overlay.
    private val session = NativePlayerSession(emit = { _, _ -> }, onTornDown = {}, presenterProvider = { activity }).also {
        it.engine = engine
        it.viewModel.engine = engine
        it.set("hostActivity", activity)
        it.set("rendererStarted", true)
        it.viewModel.onPlaybackStateSync = { it.call("syncKeepScreenOn") }
    }

    private fun NativePlayerSession.set(field: String, value: Any) {
        NativePlayerSession::class.java.getDeclaredField(field).apply { isAccessible = true }.set(this, value)
    }

    private fun NativePlayerSession.call(method: String) {
        NativePlayerSession::class.java.getDeclaredMethod(method).apply { isAccessible = true }.invoke(this)
    }

    private val keepsScreenOn: Boolean
        get() = activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON != 0

    // An error reads as paused, and a paused player is reloaded on the way back to the app: the
    // stream that failed started again under its card.
    @Test
    fun comingBackToTheErrorCardDoesNotReloadTheFailedStream() {
        session.viewModel.onPauseChanged(false)
        session.viewModel.onError("mpv could not load the media")

        session.call("runResumeRecovery")

        assertEquals(emptyList<String>(), engine.rendered)
    }

    @Test
    fun comingBackToAPausedPlayerStillRebuildsItsPicture() {
        session.viewModel.onPauseChanged(true)

        session.call("runResumeRecovery")

        assertEquals(listOf("recoverVideoOutput"), engine.rendered)
    }

    // ExoPlayer can fail while it buffers and report no end to the buffering.
    @Test
    fun anErrorWhileBufferingLetsTheScreenSleep() {
        session.viewModel.onPauseChanged(false)
        session.viewModel.onLoadingChanged(true)
        assertTrue(keepsScreenOn)

        session.viewModel.onError("Source error")

        assertFalse(keepsScreenOn)
    }

    // A stopped activity leaves the group, error card or not.
    @Test
    fun anErrorInASyncPlayGroupKeepsTheScreenOn() {
        session.viewModel.apply(PlayerPresentConfigRecord().apply { syncPlay = SyncPlayStateRecord().apply { groupId = "group" } })

        session.viewModel.onError("Source error")

        assertTrue(keepsScreenOn)
    }
}

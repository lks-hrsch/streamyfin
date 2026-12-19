package expo.modules.mpvplayer.nativeplayer

import expo.modules.mpvplayer.nativeplayer.engine.RemoteOnlyEngine
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

// On a phone the native player showed no error at all, so a failed load left a black
// screen with no way out but Back. Its error card closes the player as on iOS, under
// the error reason.
@RunWith(RobolectricTestRunner::class)
class PlayerViewModelErrorTest {
    @Test
    fun closingTheErrorCardDismissesThePlayerForTheError() {
        val viewModel = PlayerViewModel()
        val reasons = mutableListOf<String>()
        viewModel.onDismissRequested = { reasons += it }

        viewModel.onError("mpv could not load the media")
        viewModel.dismissError()

        assertEquals("mpv could not load the media", viewModel.errorMessage)
        assertEquals(listOf("error"), reasons)
    }

    @Test
    fun anErrorStopsPlaybackAndSyncsState() {
        val viewModel = PlayerViewModel()
        viewModel.onPauseChanged(false)
        var syncs = 0
        viewModel.onPlaybackStateSync = { syncs++ }

        viewModel.onError("mpv could not load the media")

        assertFalse(viewModel.isPlaying)
        assertEquals(1, syncs)
    }

    // An error reads as paused while the engine still plays: it has no change to report once the
    // next stream opens, whose pause button then did nothing.
    @Test
    fun aStreamLoadedOverTheErrorCardTakesTheEnginesPlayState() {
        val viewModel = PlayerViewModel()
        viewModel.engine = RemoteOnlyEngine().apply { isPausedState = false }
        viewModel.onPauseChanged(false)
        viewModel.onError("mpv could not load the media")

        viewModel.prepareForReload()

        assertTrue(viewModel.isPlaying)
    }

    @Test
    fun aStreamLoadedOverTheErrorCardOfAPausedPlayerStaysPaused() {
        val viewModel = PlayerViewModel()
        viewModel.engine = RemoteOnlyEngine().apply { isPausedState = true }
        viewModel.onPauseChanged(true)
        viewModel.onError("mpv could not load the media")

        viewModel.prepareForReload()

        assertFalse(viewModel.isPlaying)
    }
}

package expo.modules.mpvplayer.nativeplayer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

// A stream mpv cannot open raises an error with the player still on a spinner. What answers it has
// to say so in the user's language, stop the session reading as playing, and be dismissable.
@RunWith(RobolectricTestRunner::class)
class PlayerViewModelErrorTest {
    // The renderer sends the load failure as its wire code, which no one should read.
    @Test
    fun aLoadFailureIsToldInTheUsersLanguageAndAnyOtherErrorAsItIs() {
        val viewModel = PlayerViewModel()
        viewModel.strings = PlayerStrings(mapOf("playbackErrorDetail" to "Wiedergabefehler"))

        viewModel.onFatalError("mpvOpenFailed")
        assertEquals("Wiedergabefehler", viewModel.errorBody)
        viewModel.onFatalError("mpvLoadTimedOut")
        assertEquals("Wiedergabefehler", viewModel.errorBody)

        viewModel.onFatalError("Source error")
        assertEquals("Source error", viewModel.errorBody)
    }

    @Test
    fun withoutATranslationTheLoadFailureReadsInEnglish() {
        val viewModel = PlayerViewModel()
        viewModel.onFatalError("mpvOpenFailed")
        assertEquals("An error occurred while playing the video.", viewModel.errorBody)
    }

    // Autoplay leaves pause=false on a load that never opened, so isPlaying is true when the error
    // lands. Kept, it holds the screen on and has the media session read as playing under the card.
    // A command a remote engine refused is no such end: the receiver plays on.
    @Test
    fun onlyAFatalErrorEndsPlayback() {
        val viewModel = PlayerViewModel()
        var syncs = 0
        viewModel.onPlaybackStateSync = { syncs += 1 }
        viewModel.onPauseChanged(false)
        assertTrue(viewModel.isPlaying)
        syncs = 0

        viewModel.onError("The receiver refused the request")
        assertTrue(viewModel.isPlaying)
        assertFalse(viewModel.errorEndsPlayback)
        assertEquals(0, syncs)

        viewModel.onFatalError("mpvOpenFailed")
        assertFalse(viewModel.isPlaying)
        assertTrue(viewModel.errorEndsPlayback)
        assertEquals(1, syncs)
    }

    @Test
    fun closingTheErrorDismissesTheSessionWithTheErrorReason() {
        val viewModel = PlayerViewModel()
        val reasons = mutableListOf<String>()
        viewModel.onDismissRequested = { reasons += it }

        viewModel.dismissError()

        assertEquals(listOf("error"), reasons)
    }
}

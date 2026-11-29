package expo.modules.mpvplayer.nativeplayer

import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

// A stream mpv cannot open raises an error with the player still on a spinner. What answers it has
// to say so in the user's language.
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
}

package expo.modules.mpvplayer

/**
 * Why a load that never loaded counts as failed. The wire name is what onError carries, like
 * the Cast engine's: JS keeps it out of Sentry and the error overlays say it in the user's
 * language instead of in these words. Mirrors MPV_LOAD_FAILURE_CODES in constants/Playback.ts,
 * pinned by constants/Playback.test.ts.
 */
internal enum class MpvLoadFailure(val wireName: String) {
    OPEN_FAILED("mpvOpenFailed"),
    TIMED_OUT("mpvLoadTimedOut");

    companion object {
        fun isWireName(message: String): Boolean = values().any { it.wireName == message }
    }
}

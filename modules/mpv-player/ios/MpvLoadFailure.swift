import Foundation

/// Tells the end of a file mpv gave up on from the ends that are not failures.
///
/// mpv ends a file it could not open (401, 404, server gone) with an error, and
/// the renderer only listened for the end of file: the player kept its spinner
/// with no error. Mirror of `MpvLoadGenerations.onIdle` on Android, where
/// libmpv 1.0 passes no END_FILE reason.
enum MpvLoadFailure {
    /// Shown under the player's own "Playback error" title, as on Android.
    /// Mirrored in constants/Playback.ts (JS keeps it out of Sentry).
    static let message = "mpv could not load the media"

    /// How long a loadfile may take to open a file, in ms. Mirrors MPV_LOAD_TIMEOUT_MS in constants/Playback.ts.
    static let timeoutMs = 90_000

    /// Whether to report that the load `generation` failed: once per load, since a failed HLS open ends with
    /// one error per segment and the load timer follows. `reported` keeps the claim.
    static func claim(_ generation: UInt, reported: inout UInt) -> Bool {
        guard reported != generation else { return false }
        reported = generation
        return true
    }

    /// Whether an end of file, `endedWithError` when mpv gave MPV_END_FILE_REASON_ERROR,
    /// gave up on the file the latest load asked for: that load's file started
    /// (`activeGeneration` caught up with `latestGeneration`) and no newer load was
    /// asked since. Generation 0 is no load, as before the first one and after a teardown.
    static func isFailure(endedWithError: Bool, activeGeneration: UInt, latestGeneration: UInt) -> Bool {
        endedWithError && latestGeneration != 0 && activeGeneration == latestGeneration
    }
}

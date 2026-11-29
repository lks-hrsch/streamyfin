import Foundation

/// Why a load that never loaded counts as failed. The raw value is what the delegates and
/// onError carry, like the Cast engine's wire names: JS keeps it out of Sentry and the error
/// overlays say it in the user's language instead of in these words. Mirrors
/// MPV_LOAD_FAILURE_CODES in constants/Playback.ts, pinned by constants/Playback.test.ts.
enum MPVLoadFailure: String {
	case openFailed = "mpvOpenFailed"
	case timedOut = "mpvLoadTimedOut"
}

/// Decides, once per load, whether a signal means "this load failed". mpv reports a stream it
/// cannot open as `end-file` with reason error, once per entry of the walk it makes through the
/// segments of a failed HLS open, and reports nothing at all when the server answers every
/// request slowly. Pure so the rules are checked standalone: the renderer feeds it the signals
/// (`end-file` error, a refused `loadfile`, the timer) and acts on a `true`. Confined to the
/// renderer's serial queue.
struct MPVLoadOutcome {
	/// How long a load may take to open before it fails, in ms. Mirrors MPV_LOAD_TIMEOUT_MS in
	/// constants/Playback.ts; constants/Playback.test.ts pins the two together.
	static let timeoutMs = 90_000

	/// The latest load while it has neither loaded, failed nor been torn down.
	private var openingGeneration: UInt?

	/// A load started: it is the only one that counts from here, and it is still opening.
	mutating func begin(generation: UInt) {
		openingGeneration = generation
	}

	/// The file of `generation` loaded. nil is a load waiting for its file: it says nothing about
	/// the latest load, which may be a newer one.
	mutating func markLoaded(generation: UInt?) {
		if generation == openingGeneration { openingGeneration = nil }
	}

	/// True exactly once while `generation` is the latest load and still opening. A replaced
	/// load's late signals (its timer, its `end-file`), a loaded or already failed load, and
	/// anything after `cancel()` answer false.
	mutating func claimFailure(generation: UInt) -> Bool {
		guard generation == openingGeneration else { return false }
		openingGeneration = nil
		return true
	}

	/// Teardown: no load is opening any more.
	mutating func cancel() {
		openingGeneration = nil
	}
}

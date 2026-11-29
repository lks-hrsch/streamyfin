import Foundation

// When a load that never loaded counts as failed: once per load, only for the latest one, and
// never after its file loaded or after a teardown.
@main
enum MPVLoadOutcomeTests {
	static func main() {
		var cases = 0
		func expect(_ condition: Bool, _ what: String) {
			cases += 1
			precondition(condition, what)
		}

		var outcome = MPVLoadOutcome()
		outcome.begin(generation: 1)
		expect(outcome.claimFailure(generation: 1), "a load that never loaded fails")
		expect(!outcome.claimFailure(generation: 1), "a load fails once, however many signals follow")

		outcome = MPVLoadOutcome()
		outcome.begin(generation: 1)
		outcome.begin(generation: 2)
		expect(!outcome.claimFailure(generation: 1), "a replaced load's signals do not fail the new load")
		expect(outcome.claimFailure(generation: 2), "the new load still fails on its own")

		outcome = MPVLoadOutcome()
		outcome.begin(generation: 1)
		outcome.markLoaded(generation: 1)
		expect(!outcome.claimFailure(generation: 1), "a loaded load never fails")

		outcome = MPVLoadOutcome()
		outcome.begin(generation: 1)
		outcome.begin(generation: 2)
		outcome.markLoaded(generation: 1)
		outcome.markLoaded(generation: nil)
		expect(outcome.claimFailure(generation: 2), "a stale or unknown load's file does not mark the latest as loaded")

		outcome = MPVLoadOutcome()
		outcome.begin(generation: 1)
		_ = outcome.claimFailure(generation: 1)
		outcome.begin(generation: 2)
		expect(outcome.claimFailure(generation: 2), "a new load after a failure can fail again")

		outcome = MPVLoadOutcome()
		expect(!outcome.claimFailure(generation: 0), "before any load, generation 0 fails nothing")
		expect(!outcome.claimFailure(generation: 1), "before any load, nothing fails")
		outcome.begin(generation: 1)
		outcome.cancel()
		expect(!outcome.claimFailure(generation: 1), "after a teardown nothing fails")

		print("PASS: mpv load outcome (\(cases) cases)")
	}
}

package expo.modules.mpvplayer

import org.junit.Assert.*
import org.junit.Test

class MpvLoadGenerationsTest {
    // A load as load() makes it: a generation, then the playlist entry loadfile created.
    private fun MpvLoadGenerations.load(entryId: Long): Long = begin().also { queue(it, entryId) }

    private fun playing(entryId: Long = 1): Pair<MpvLoadGenerations, Long> {
        val generations = MpvLoadGenerations()
        val generation = generations.load(entryId)
        generations.onStartFile(entryId)
        return generations to generation
    }

    @Test fun replacedFileValuesAreNotCurrentUntilTheNewFileStarts() {
        val (generations, first) = playing()
        assertEquals(first, generations.current)

        val second = generations.load(entryId = 2)
        assertNull(generations.current)
        generations.onStartFile(2)
        assertEquals(second, generations.current)
    }

    @Test fun valueReadBeforeALoadIsNotWrittenAfterIt() {
        val (generations, _) = playing()
        generations.begin()
        // load() seeded the cache with the new file's start position.
        var cachedPosition = 0.0
        val written = generations.ifCurrent { cachedPosition = 562.7 }
        assertNull(written)
        assertEquals(0.0, cachedPosition, 0.0)
    }

    @Test fun reportTakenBeforeALoadIsStaleOnDelivery() {
        val (generations, _) = playing()
        val stamped = generations.ifCurrent {}!!
        assertTrue(generations.isLatest(stamped))
        generations.begin()
        assertFalse(generations.isLatest(stamped))
    }

    @Test fun loadReplacedBeforeItsFileStartedDoesNotHoldTheNextOneBack() {
        val (generations, _) = playing()
        generations.load(entryId = 2)
        val third = generations.load(entryId = 3)
        // mpv dropped entry 2 for entry 3 before starting it: only 3 starts.
        generations.onStartFile(3)
        assertEquals(third, generations.current)

        val fourth = generations.load(entryId = 4)
        generations.onStartFile(4)
        assertEquals(fourth, generations.current)
    }

    @Test fun olderFileStartingWhileANewerLoadWaitsIsNotCurrent() {
        val (generations, _) = playing()
        generations.load(entryId = 2)
        val third = generations.load(entryId = 3)
        generations.onStartFile(2)
        assertNull(generations.current)
        generations.onStartFile(3)
        assertEquals(third, generations.current)
    }

    @Test fun startThatBeatsTheLoadToItsEntryStillCounts() {
        val (generations, _) = playing()
        val second = generations.begin()
        // The event thread saw mpv start entry 2 before load() recorded it.
        generations.onStartFile(2)
        generations.queue(second, 2)
        assertEquals(second, generations.current)
    }

    @Test fun startOfAFileNoLongerInThePlaylistChangesNothing() {
        val (generations, first) = playing()
        generations.onStartFile(null)
        assertEquals(first, generations.current)
    }

    @Test fun loadWithoutAnEntryIdStillBecomesCurrentAtTheNextStart() {
        val (generations, _) = playing()
        val second = generations.begin()
        // The entry id read after loadfile failed.
        generations.queue(second, null)
        assertNull(generations.current)
        assertTrue(generations.onStartFile(7))
        assertEquals(second, generations.current)
    }

    @Test fun startNamingAKnownLoadWinsOverOneWithoutAnEntryId() {
        val (generations, _) = playing()
        generations.queue(generations.begin(), null)
        val third = generations.load(entryId = 3)
        assertTrue(generations.onStartFile(3))
        assertEquals(third, generations.current)
    }

    @Test fun startNamingNoPendingLoadChangesNothingAndSaysSo() {
        val (generations, first) = playing()
        assertFalse(generations.onStartFile(42))
        assertEquals(first, generations.current)
    }

    @Test fun nothingIsCurrentAfterTeardownUntilTheNextLoadStarts() {
        val (generations, _) = playing()
        generations.reset()
        assertNull(generations.current)
        val next = generations.load(entryId = 2)
        assertNull(generations.current)
        generations.onStartFile(2)
        assertEquals(next, generations.current)
    }

    // A load as load() leaves it once loadfile returned: begun, queued, issued.
    private fun MpvLoadGenerations.issued(entryId: Long): Long = load(entryId).also { markIssued(it) }

    @Test fun loadThatNeverLoadedFailsOnce() {
        val generations = MpvLoadGenerations()
        val generation = generations.begin()
        assertTrue(generations.claimFailure(generation))
        // The timer, the idle and 120 segment errors all land on the one load.
        assertFalse(generations.claimFailure(generation))
    }

    @Test fun replacedLoadsSignalsDoNotFailTheNewLoad() {
        val generations = MpvLoadGenerations()
        val first = generations.begin()
        val second = generations.begin()
        // The replaced load's timer, and its end that stop sends.
        assertFalse(generations.claimFailure(first))
        assertTrue(generations.claimFailure(second))
    }

    @Test fun loadedLoadNeverFails() {
        val (generations, first) = playing()
        generations.markLoaded()
        // Its timer firing late, or an error in the middle of playback.
        assertFalse(generations.claimFailure(first))
    }

    @Test fun fileLoadedOfAReplacedFileDoesNotMarkTheNewLoadAsLoaded() {
        val (generations, _) = playing()
        val second = generations.load(entryId = 2)
        // The old file's event, handled after load() began the new one and before its file started.
        generations.markLoaded()
        assertTrue(generations.claimFailure(second))
    }

    // The failure is claimed on the event thread and reported on the main one, where load() may
    // have begun the next load in between: the report checks isLatest, and the claim of the old
    // load must leave the new one to fail on its own.
    @Test fun failureClaimedForAReplacedLoadLeavesTheNewLoadItsOwn() {
        val generations = MpvLoadGenerations()
        val first = generations.issued(entryId = 1)
        assertEquals(first, generations.claimIssuedFailure())
        val second = generations.begin()
        assertFalse(generations.isLatest(first))
        // The idle that load()'s stop leaves, before the new loadfile returned.
        assertNull(generations.claimIssuedFailure())
        generations.markIssued(second)
        assertEquals(second, generations.claimIssuedFailure())
    }

    @Test fun newLoadAfterAFailureCanFailAgain() {
        val generations = MpvLoadGenerations()
        assertTrue(generations.claimFailure(generations.begin()))
        assertTrue(generations.claimFailure(generations.begin()))
    }

    @Test fun nothingFailsBeforeAnyLoadOrAfterTeardown() {
        val generations = MpvLoadGenerations()
        assertFalse(generations.claimFailure(0))
        assertFalse(generations.claimFailure(1))
        val generation = generations.begin()
        generations.reset()
        assertFalse(generations.claimFailure(generation))
    }

    @Test fun idleBeforeTheLoadWasIssuedFailsNothing() {
        val generations = MpvLoadGenerations()
        val generation = generations.begin()
        // stop inside load() leaves mpv idle for a moment: not this load's failure.
        assertNull(generations.claimIssuedFailure())
        generations.markIssued(generation)
        assertEquals(generation, generations.claimIssuedFailure())
        assertNull(generations.claimIssuedFailure())
    }

    @Test fun idleOfAnOlderLoadDoesNotFailANewerLoadThatIsNotIssuedYet() {
        val generations = MpvLoadGenerations()
        generations.issued(entryId = 1)
        val second = generations.begin()
        assertNull(generations.claimIssuedFailure())
        generations.markIssued(second)
        assertEquals(second, generations.claimIssuedFailure())
    }

    @Test fun issuedMarkOfAReplacedLoadIsIgnored() {
        val generations = MpvLoadGenerations()
        val first = generations.begin()
        generations.begin()
        generations.markIssued(first)
        assertNull(generations.claimIssuedFailure())
    }

    @Test fun loadedOrTornDownLoadIsNeverFailedByIdle() {
        val (loaded, _) = playing()
        loaded.markIssued(loaded.current!!)
        loaded.markLoaded()
        assertNull(loaded.claimIssuedFailure())

        val (tornDown, _) = playing()
        tornDown.markIssued(tornDown.current!!)
        tornDown.reset()
        assertNull(tornDown.claimIssuedFailure())
    }

    @Test fun timerAndIdleShareTheOneFailure() {
        val generations = MpvLoadGenerations()
        val generation = generations.issued(entryId = 1)
        assertEquals(generation, generations.claimIssuedFailure())
        assertFalse(generations.claimFailure(generation))

        val next = generations.issued(entryId = 2)
        assertTrue(generations.claimFailure(next))
        assertNull(generations.claimIssuedFailure())
    }
}

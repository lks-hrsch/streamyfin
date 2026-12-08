import Foundation

/// The Apple TV player's clickpad pan. Pausing used to scrub: the thumb that
/// rests on the clickpad and rolls as it clicks armed a scrub (which pauses),
/// moved its target, and the very press meant to pause committed it, so the
/// video jumped and played on. NativePlayerViewController feeds TVRemotePanGate
/// the pan and the thumb's presses and carries out what it answers, so these
/// cases check the answers themselves: a pan the gate never answers
/// `.beginScrub` leaves no scrub for Play/Pause or Select to commit.
@main
enum TVRemotePanGateTests {
    typealias Gate = TVRemotePanGate
    static var failures = 0

    static func expect(_ condition: Bool, _ message: @autoclosure () -> String) {
        if !condition {
            failures += 1
            print("FAIL: \(message())")
        }
    }

    /// One case: a failed guard returns from it alone, not from the rest.
    static func scenario(_ body: () -> Void) { body() }

    static func close(_ a: Double, _ b: Double) -> Bool { abs(a - b) < 0.000001 }

    static func close(_ a: Gate.Travel, _ b: Gate.Travel) -> Bool {
        close(a.x, b.x) && close(a.y, b.y) && close(a.milliseconds, b.milliseconds)
    }

    /// The calls handlePan and pressesBegan make, with what the gate answered
    /// kept for the checks.
    struct Remote {
        var gate = Gate()
        var actions: [Gate.Action] = []

        mutating func touch(at time: Double, scrubArmed: Bool = false) {
            gate.begin(scrubArmed: scrubArmed, at: time)
        }

        @discardableResult
        mutating func slide(dx: Double, dy: Double = 0, velocity: Double = 600, canScrub: Bool = true, at time: Double) -> Gate.Action {
            let action = gate.move(dx: dx, dy: dy, velocity: velocity, canScrub: canScrub, at: time)
            actions.append(action)
            return action
        }

        mutating func lift() {
            gate.end()
        }

        mutating func press(at time: Double) -> Gate.Stopped {
            gate.pressBegan(at: time)
        }

        var armedScrub: Bool {
            actions.contains { if case .beginScrub = $0 { return true } else { return false } }
        }

        var summonedChrome: Bool {
            actions.contains { if case .showControls = $0 { return true } else { return false } }
        }

        var didAnything: Bool {
            actions.contains { $0 != .none }
        }
    }

    static func main() {
        pausingWithTheThumbOnTheClickpad()
        swiping()

        if failures > 0 {
            print("TVRemotePanGate: \(failures) failed")
            exit(1)
        }
        print("TVRemotePanGate tests passed")
    }

    // MARK: - The report: a thumb resting or clicking arms no scrub

    static func pausingWithTheThumbOnTheClickpad() {
        scenario {
            // The thumb rests on the clickpad and drifts a little, then stays,
            // and Play/Pause comes a while later. Only the dead zone keeps the
            // drift from arming a scrub the press would commit.
            var remote = Remote()
            remote.touch(at: 0)
            remote.slide(dx: 14, dy: 3, velocity: 700, at: 0.02)
            remote.slide(dx: 12, dy: -2, velocity: 600, at: 0.04)
            remote.slide(dx: 10, dy: 1, velocity: 500, at: 0.06)
            let stopped = remote.press(at: 0.6)
            remote.lift()
            expect(!remote.didAnything, "drift then Play/Pause: the pan does nothing, got \(remote.actions)")
            guard case .pan(let travel) = stopped else {
                return expect(false, "drift then Play/Pause: the press stops the pan, got \(stopped)")
            }
            expect(close(travel, Gate.Travel(x: 36, y: 2, milliseconds: 600)),
                   "drift then Play/Pause: stopped 36 pt in after 600 ms, got \(travel)")
        }
        scenario {
            // The same drift, but the thumb lifts before Play/Pause, which sits
            // below the clickpad. Nothing is armed, so there is nothing to
            // commit, whatever order the lift and the press come in.
            var remote = Remote()
            remote.touch(at: 0)
            remote.slide(dx: 14, dy: 3, velocity: 700, at: 0.02)
            remote.slide(dx: 12, dy: -2, velocity: 600, at: 0.04)
            remote.slide(dx: 10, dy: 1, velocity: 500, at: 0.06)
            remote.lift()
            let stopped = remote.press(at: 0.22)
            expect(!remote.didAnything, "drift, lift, then Play/Pause: the pan does nothing, got \(remote.actions)")
            expect(stopped == .nothing, "drift, lift, then Play/Pause: no pan left to stop, got \(stopped)")
        }
        scenario {
            // Clicking the centre with the thumb on it: the pad rolls as the
            // switch goes down and again while it is held. The press stops the
            // pan, so the roll after it counts for nothing.
            var remote = Remote()
            remote.touch(at: 0)
            remote.slide(dx: 30, dy: 8, velocity: 2_500, at: 0.03)
            remote.slide(dx: 25, dy: 6, velocity: 2_500, at: 0.05)
            let stopped = remote.press(at: 0.08)
            remote.slide(dx: 40, dy: 10, velocity: 3_000, at: 0.1)
            remote.slide(dx: 30, dy: 5, velocity: 3_000, at: 0.12)
            remote.slide(dx: 20, velocity: 1_000, at: 0.2)
            remote.lift()
            expect(!remote.didAnything, "rolling click: the pan does nothing, got \(remote.actions)")
            guard case .pan(let travel) = stopped else {
                return expect(false, "rolling click: the press stops the pan, got \(stopped)")
            }
            expect(close(travel.x, 55), "rolling click: stopped 55 pt in, got \(travel.x)")
        }
        scenario {
            // A thumb resting on the clickpad while watching trembles back and
            // forth; that never adds up to a swipe.
            var remote = Remote()
            remote.touch(at: 0)
            for step in 0..<40 {
                let sign: Double = step.isMultiple(of: 2) ? 1 : -1
                remote.slide(dx: 45 * sign, dy: 5 * sign, at: Double(step) * 0.05)
            }
            remote.lift()
            expect(!remote.didAnything, "trembling thumb: the pan does nothing, got \(remote.actions.filter { $0 != .none })")
        }
        scenario {
            // Pausing first, then the thumb settles back on the clickpad.
            var remote = Remote()
            _ = remote.press(at: 0)
            remote.touch(at: 0.15)
            remote.slide(dx: 30, velocity: 1_500, at: 0.17)
            remote.slide(dx: 25, velocity: 1_500, at: 0.19)
            remote.lift()
            expect(!remote.didAnything, "settling after Play/Pause: the pan does nothing, got \(remote.actions)")
        }
    }

    // MARK: - Swipes scrub as before

    static func swiping() {
        scenario {
            // A swipe arms the scrub where it crosses the dead zone and moves
            // it by what its steps add up to; further steps move it at once.
            var remote = Remote()
            remote.touch(at: 0)
            let first = remote.slide(dx: 50, dy: 3, velocity: 1_200, at: 0.03)
            let crossing = remote.slide(dx: 50, dy: 3, velocity: 1_200, at: 0.06)
            let next = remote.slide(dx: 50, velocity: 1_200, at: 0.09)
            let step = Gate.scrubSeconds(points: 50, velocity: 1_200)
            expect(first == .none, "swipe right: nothing inside the dead zone, got \(first)")
            guard case .beginScrub(let seconds, let travel) = crossing else {
                return expect(false, "swipe right: arms the scrub at 100 pt, got \(crossing)")
            }
            expect(close(seconds, 2 * step), "swipe right: moves by both steps, \(2 * step) s, got \(seconds)")
            expect(close(travel, Gate.Travel(x: 100, y: 6, milliseconds: 60)),
                   "swipe right: logs 100 pt in 60 ms, got \(travel)")
            expect(next == .moveScrub(seconds: step), "swipe right: the next step moves the scrub, got \(next)")
        }
        scenario {
            // Each step of the dead zone counts at its own velocity: a crawl
            // that ends in a flick moves what the steps add up to, about 9.5 s,
            // not 105 pt at the flick's rate (32.5 s).
            var remote = Remote()
            remote.touch(at: 0)
            var expected = 0.0
            for step in 1...9 {
                remote.slide(dx: 10, velocity: 200, at: Double(step) * 0.05)
                expected += Gate.scrubSeconds(points: 10, velocity: 200)
            }
            let crossing = remote.slide(dx: 15, velocity: 3_000, at: 0.5)
            expected += Gate.scrubSeconds(points: 15, velocity: 3_000)
            guard case .beginScrub(let seconds, _) = crossing else {
                return expect(false, "crawl then flick: arms the scrub, got \(crossing)")
            }
            expect(close(seconds, expected), "crawl then flick: moves \(expected) s, got \(seconds)")
            expect(seconds < 10, "crawl then flick: under 10 s, got \(seconds)")
        }
        scenario {
            var remote = Remote()
            remote.touch(at: 0)
            for step in 1...3 {
                remote.slide(dx: -50, dy: -3, velocity: -1_200, at: Double(step) * 0.03)
            }
            guard case .beginScrub(let seconds, _) = remote.actions[1] else {
                return expect(false, "swipe left: arms the scrub, got \(remote.actions)")
            }
            expect(seconds < 0, "swipe left: moves back, got \(seconds)")
        }
        scenario {
            // A slide past the dead zone is a swipe, whatever comes after it:
            // the scrub stays armed, and a Play/Pause after the lift commits
            // it. The gate takes nothing back; with the thumb still down, the
            // press logs how long after the arming it came, the number a
            // take-back would have to be measured from.
            var remote = Remote()
            remote.touch(at: 0)
            remote.slide(dx: 60, velocity: 3_000, at: 0.02)
            remote.slide(dx: 60, velocity: 3_000, at: 0.04)
            expect(remote.armedScrub, "slide past the dead zone: arms the scrub")
            var lifted = remote
            lifted.lift()
            let afterLift = lifted.press(at: 0.2)
            expect(afterLift == .nothing, "slide, lift, Play/Pause: nothing to stop, got \(afterLift)")
            let stopped = remote.press(at: 0.1)
            guard case .scrub(let armedAgo) = stopped else {
                return expect(false, "slide, Play/Pause: stops the scrubbing pan, got \(stopped)")
            }
            expect(close(armedAgo, 60), "slide, Play/Pause: armed 60 ms before the press, got \(armedAgo)")
        }
        scenario {
            // Clicking to commit without lifting the thumb: the click's roll
            // must not move the target the user has been looking at.
            var remote = Remote()
            remote.touch(at: 0)
            for step in 1...10 {
                remote.slide(dx: 50, velocity: 1_200, at: Double(step) * 0.03)
            }
            let before = remote.actions.count
            let stopped = remote.press(at: 1.0)
            remote.slide(dx: 40, velocity: 3_000, at: 1.02)
            remote.slide(dx: 30, velocity: 3_000, at: 1.04)
            remote.lift()
            expect(remote.actions[before...].allSatisfy { $0 == .none },
                   "commit click with the thumb down: the roll moves nothing, got \(remote.actions[before...])")
            guard case .scrub(let armedAgo) = stopped else {
                return expect(false, "commit click with the thumb down: stops the scrubbing pan, got \(stopped)")
            }
            expect(close(armedAgo, 940), "commit click with the thumb down: armed 940 ms before, got \(armedAgo)")
        }
        scenario {
            // Lifting keeps the scrub armed and the next pan moves it at once,
            // in small steps too: fine adjustment has no dead zone. A press
            // stops that pan as well, with no line to log: an earlier pan
            // armed the scrub.
            var remote = Remote()
            remote.touch(at: 1.0, scrubArmed: true)
            let step = remote.slide(dx: 10, velocity: 200, at: 1.02)
            expect(step == .moveScrub(seconds: Gate.scrubSeconds(points: 10, velocity: 200)),
                   "pan on an armed scrub: moves it at once, got \(step)")
            let stopped = remote.press(at: 1.5)
            let after = remote.slide(dx: 30, velocity: 2_000, at: 1.52)
            expect(stopped == .nothing, "pan on an armed scrub: nothing to log, got \(stopped)")
            expect(after == .none, "pan on an armed scrub: a press stops it, got \(after)")
        }
        scenario {
            // An up or down swipe summons the chrome and never scrubs.
            var remote = Remote()
            remote.touch(at: 0)
            for step in 1...6 {
                remote.slide(dx: 4, dy: 50, at: Double(step) * 0.03)
            }
            expect(remote.summonedChrome, "swipe down: the chrome shows")
            expect(remote.actions.filter { $0 != .none }.count == 1, "swipe down: once, got \(remote.actions)")
            expect(!remote.armedScrub, "swipe down: no scrub is armed")
        }
        scenario {
            // The touch that made a press stays the press until it lifts; the
            // next touch is a pan again.
            var remote = Remote()
            remote.touch(at: 0)
            remote.slide(dx: 20, at: 0.02)
            _ = remote.press(at: 0.05)
            remote.slide(dx: 60, at: 0.2)
            remote.slide(dx: 60, at: 0.25)
            remote.lift()
            expect(!remote.didAnything, "slide after a press, same touch: does nothing, got \(remote.actions)")
            remote.touch(at: 0.5)
            remote.slide(dx: 60, at: 0.52)
            remote.slide(dx: 60, at: 0.54)
            expect(remote.armedScrub, "swipe after a press, new touch: arms the scrub")
        }
        scenario {
            // A stream that cannot seek yet refuses the scrub, and the rest of
            // that touch does nothing.
            var remote = Remote()
            remote.touch(at: 0)
            remote.slide(dx: 60, canScrub: false, at: 0.02)
            remote.slide(dx: 60, canScrub: false, at: 0.04)
            remote.slide(dx: 60, canScrub: true, at: 0.06)
            remote.lift()
            expect(!remote.didAnything, "not ready to seek: the pan does nothing, got \(remote.actions)")
            var armed = Remote()
            armed.touch(at: 0, scrubArmed: true)
            armed.slide(dx: 10, canScrub: false, at: 0.02)
            armed.slide(dx: 10, canScrub: true, at: 0.04)
            expect(!armed.didAnything, "armed scrub, error up: the pan does nothing, got \(armed.actions)")
        }
        scenario {
            // The pan rate: slow drags are fine, flicks are capped.
            let slow = Gate.scrubSeconds(points: 100, velocity: 0)
            expect(close(slow, 5), "100 pt at rest: 5 s, got \(slow)")
            let flick = Gate.scrubSeconds(points: -100, velocity: -50_000)
            expect(flick == -100, "100 pt flicked: capped at 1 s per point, got \(flick)")
        }
    }
}

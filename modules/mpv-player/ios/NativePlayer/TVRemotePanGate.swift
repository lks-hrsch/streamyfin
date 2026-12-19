import Foundation

/// What a pan on the Siri Remote's clickpad means to the Apple TV player
/// while no focusable layer is up (NativePlayerViewController's recognizer
/// mode). The controller feeds it the pan and the thumb's presses and carries
/// out what it answers, so tests/native/TVRemotePanGateTests.swift
/// (scripts/ios/test-tv-remote-pan.sh) checks the decisions the player makes.
///
/// A thumb on the clickpad is not a swipe. It rests there between presses,
/// trembles, and rolls as it clicks. Taken as a swipe, that movement armed a
/// scrub, which pauses and moves the target, and the press the thumb was
/// making (Play/Pause, Select) then committed it: pausing jumped elsewhere
/// and played on. So a pan travels a dead zone before it arms a scrub or
/// summons the chrome, and a press stops the pan in progress: the rest of
/// that touch is the press.
struct TVRemotePanGate {
	/// How far a pan came and how long it took, for the log: the dead zone is
	/// reasoned, not measured, and these numbers from a real remote are what
	/// can measure it.
	struct Travel: Equatable {
		/// Net movement on each axis, in points.
		var x: Double
		var y: Double
		/// Since the pan began.
		var milliseconds: Double
	}

	enum Action: Equatable {
		case none
		/// A vertical swipe: summon the chrome.
		case showControls(Travel)
		/// A horizontal swipe crossed the dead zone: arm a scrub and move it by
		/// `seconds`, what the travel so far adds up to step by step.
		case beginScrub(seconds: Double, Travel)
		/// Move the armed scrub.
		case moveScrub(seconds: Double)
	}

	/// What a press stopped, for the log.
	enum Stopped: Equatable {
		/// No pan, or one moving a scrub an earlier pan armed.
		case nothing
		/// A pan still inside the dead zone: presses reach the controller during
		/// a pan, and this is how far a click's roll had come.
		case pan(Travel)
		/// The pan that armed the scrub, this long before the press. A short time
		/// on a click is a click's roll crossing the dead zone; the scrub stays
		/// armed for the press to act on.
		case scrub(armedMillisecondsAgo: Double)
	}

	/// How far, in points along one axis, a pan travels before it arms a
	/// scrub or summons the chrome. The touch surface spans roughly the
	/// 1920pt screen, so this is about a twentieth of a swipe across it: past
	/// a resting thumb's tremble and settle, well short of any deliberate
	/// swipe. A scrub already armed takes no dead zone, so fine adjustments
	/// keep moving it at once.
	static let deadZonePoints: Double = 100

	/// Seconds moved per pan point at rest — a slow drag gives fine control.
	private static let panBaseSecondsPerPoint: Double = 0.05
	/// Finger velocity (points/sec) at which acceleration reaches 2x base.
	private static let panAccelerationReferenceVelocity: Double = 1000
	/// Curve exponent: >1 keeps slow drags fine and rewards hard flicks.
	private static let panAccelerationPower: Double = 1.5
	/// Acceleration ceiling so a violent flick can't cross a whole film.
	private static let panMaxSecondsPerPoint: Double = 1.0

	/// Seconds a scrub moves for `points` of horizontal pan at `velocity`
	/// (points/sec): the same physical distance covers seconds when dragged
	/// slowly and minutes when flicked (system-player feel).
	static func scrubSeconds(points: Double, velocity: Double) -> Double {
		let boost = pow(abs(velocity) / panAccelerationReferenceVelocity, panAccelerationPower)
		return points * min(panBaseSecondsPerPoint * (1 + boost), panMaxSecondsPerPoint)
	}

	/// A pan travelling the dead zone. The sums are net, so a tremble back and
	/// forth never adds up; `seconds` is what the steps would have moved the
	/// scrub, each at its own velocity.
	private struct Pending {
		var x = 0.0
		var y = 0.0
		var seconds = 0.0
		let since: Double

		func travel(at time: Double) -> Travel {
			Travel(x: x, y: y, milliseconds: (time - since) * 1000)
		}
	}

	private enum Phase {
		/// No pan, or the rest of a touch that does nothing more.
		case idle
		case pending(Pending)
		/// Driving the scrub; `armedAt` when this pan armed it.
		case scrubbing(armedAt: Double?)
	}

	private var phase: Phase = .idle

	mutating func begin(scrubArmed: Bool, at time: Double) {
		phase = scrubArmed ? .scrubbing(armedAt: nil) : .pending(Pending(since: time))
	}

	/// One step of the pan: `velocity` is the horizontal one, in points/sec.
	/// `canScrub` is false while the player cannot seek (not loaded, an error
	/// up); a pan that would scrub then does nothing more.
	mutating func move(dx: Double, dy: Double, velocity: Double, canScrub: Bool, at time: Double) -> Action {
		switch phase {
		case .idle:
			return .none
		case .scrubbing:
			guard canScrub else {
				phase = .idle
				return .none
			}
			return .moveScrub(seconds: Self.scrubSeconds(points: dx, velocity: velocity))
		case .pending(var pending):
			pending.x += dx
			pending.y += dy
			pending.seconds += Self.scrubSeconds(points: dx, velocity: velocity)
			guard max(abs(pending.x), abs(pending.y)) >= Self.deadZonePoints else {
				phase = .pending(pending)
				return .none
			}
			if abs(pending.y) > abs(pending.x) {
				phase = .idle
				return .showControls(pending.travel(at: time))
			}
			guard canScrub else {
				phase = .idle
				return .none
			}
			phase = .scrubbing(armedAt: time)
			return .beginScrub(seconds: pending.seconds, pending.travel(at: time))
		}
	}

	/// The thumb lifted. A scrub stays armed; the next pan drives it.
	mutating func end() {
		phase = .idle
	}

	/// A press the thumb makes: the pan in progress does nothing more for the
	/// rest of its touch.
	mutating func pressBegan(at time: Double) -> Stopped {
		defer { phase = .idle }
		switch phase {
		case .idle, .scrubbing(armedAt: nil):
			return .nothing
		case .pending(let pending):
			return .pan(pending.travel(at: time))
		case .scrubbing(let armedAt?):
			return .scrub(armedMillisecondsAgo: (time - armedAt) * 1000)
		}
	}
}

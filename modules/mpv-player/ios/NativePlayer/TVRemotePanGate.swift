import Foundation

/// What a pan on the Siri Remote's clickpad means to the Apple TV player
/// while no focusable layer is up (NativePlayerViewController's recognizer
/// mode). The controller feeds it the pan and the thumb's presses and carries
/// out exactly what it answers, so tests/native/TVRemotePanGateTests.swift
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
	/// How far a pan came, for the log. The dead zone is reasoned, not
	/// measured; these numbers from a real remote are what can measure it.
	struct Travel: Equatable {
		/// Net movement on each axis, in points.
		var x: Double
		var y: Double
		/// The farthest the net movement got along either axis: how close the
		/// pan came to the dead zone.
		var peak: Double
		/// Since the pan began.
		var milliseconds: Double

		var logDescription: String {
			String(format: "dx %+.0f dy %+.0f pt, peak %.0f pt, %.0f ms", x, y, peak, milliseconds)
		}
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
		case nothing
		/// A pan still inside the dead zone.
		case pan(Travel)
		/// A pan driving the scrub, and how long before the press it armed it
		/// (nil when an earlier pan did). A short time on a click would be a
		/// click's roll crossing the dead zone; the scrub stays armed for the
		/// press to act on.
		case scrub(armedMillisecondsAgo: Double?)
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

	private enum Phase {
		case idle
		/// Travelling the dead zone. The sums are net, so a tremble back and
		/// forth never adds up; `seconds` is what the steps would have moved
		/// the scrub, each at its own velocity.
		case pending(x: Double, y: Double, peak: Double, seconds: Double, since: Double)
		/// Driving the scrub; `armedAt` when this pan armed it.
		case scrubbing(armedAt: Double?)
		/// Done for the rest of this touch.
		case spent
	}

	private var phase: Phase = .idle
	private var pressHeld = false

	/// A new pan. Returns false when it began under a press: it is that
	/// press's roll and does nothing.
	@discardableResult
	mutating func begin(scrubArmed: Bool, at time: Double) -> Bool {
		if pressHeld {
			phase = .spent
			return false
		}
		phase = scrubArmed
			? .scrubbing(armedAt: nil)
			: .pending(x: 0, y: 0, peak: 0, seconds: 0, since: time)
		return true
	}

	/// One step of the pan: `velocity` is the horizontal one, in points/sec.
	/// `canScrub` is false while the player cannot seek (not loaded, an error
	/// up); a pan that would scrub then does nothing more.
	mutating func move(dx: Double, dy: Double, velocity: Double, canScrub: Bool, at time: Double) -> Action {
		switch phase {
		case .idle, .spent:
			return .none
		case .scrubbing:
			guard canScrub else {
				phase = .spent
				return .none
			}
			return .moveScrub(seconds: Self.scrubSeconds(points: dx, velocity: velocity))
		case .pending(let x, let y, let peak, let seconds, let since):
			let netX = x + dx
			let netY = y + dy
			let reach = max(abs(netX), abs(netY))
			let travel = Travel(x: netX, y: netY, peak: max(peak, reach), milliseconds: (time - since) * 1000)
			let sum = seconds + Self.scrubSeconds(points: dx, velocity: velocity)
			guard reach >= Self.deadZonePoints else {
				phase = .pending(x: netX, y: netY, peak: travel.peak, seconds: sum, since: since)
				return .none
			}
			if abs(netY) > abs(netX) {
				phase = .spent
				return .showControls(travel)
			}
			guard canScrub else {
				phase = .spent
				return .none
			}
			phase = .scrubbing(armedAt: time)
			return .beginScrub(seconds: sum, travel)
		}
	}

	/// The thumb lifted. A scrub stays armed; the next pan drives it. Returns
	/// the travel of a pan that never left the dead zone, for the log.
	@discardableResult
	mutating func end(at time: Double) -> Travel? {
		defer { phase = .idle }
		guard case .pending(let x, let y, let peak, _, let since) = phase else { return nil }
		return Travel(x: x, y: y, peak: peak, milliseconds: (time - since) * 1000)
	}

	/// A press the thumb makes: the pan in progress stops for the rest of its
	/// touch, and a pan beginning before the press ends is the press too.
	mutating func pressBegan(at time: Double) -> Stopped {
		pressHeld = true
		switch phase {
		case .idle, .spent:
			return .nothing
		case .pending(let x, let y, let peak, _, let since):
			phase = .spent
			return .pan(Travel(x: x, y: y, peak: peak, milliseconds: (time - since) * 1000))
		case .scrubbing(let armedAt):
			phase = .spent
			return .scrub(armedMillisecondsAgo: armedAt.map { (time - $0) * 1000 })
		}
	}

	mutating func pressEnded() {
		pressHeld = false
	}
}

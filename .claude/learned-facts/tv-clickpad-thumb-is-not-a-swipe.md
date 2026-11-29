# A Thumb on the Siri Remote's Clickpad Is Not a Swipe

**Date**: 2026-11-12, reworked 2026-11-29
**Category**: native-modules
**Key files**: `modules/mpv-player/ios/NativePlayer/TVRemotePanGate.swift`, `modules/mpv-player/ios/NativePlayer/NativePlayerViewController.swift`, `tests/native/TVRemotePanGateTests.swift`, `scripts/ios/test-tv-remote-pan.sh`

## Detail

The Apple TV player's recognizer mode (zone `.none`: chrome hidden, or a scrub armed) has a `UIPanGestureRecognizer` on the clickpad. It begins after a few points of movement, and a thumb produces that without any intent to swipe: it rests on the clickpad between presses, trembles, rolls as it clicks the centre, slides to the ring's edge. Until the fix, `.began` armed a scrub on the first horizontally leaning movement. Arming pauses and shows the trickplay bar, the roll moved the target, and the press the thumb was making committed it: Play/Pause on an armed scrub seeks and plays, Select seeks. Pausing jumped and played on.

Every pan now goes through `TVRemotePanGate`, and the controller carries out exactly what it answers:
- **Dead zone**: a pan travels `deadZonePoints` of net movement on one axis before it arms a scrub or, vertically, summons the chrome. Net, so a tremble never adds up. The steps inside it are summed at their own velocity and moved at the crossing, the seconds the old per-step code moved. An armed scrub takes no dead zone.
- **A press stops the pan**: `pressesBegan` reports the thumb's presses (select, Play/Pause, the arrows; not Menu, which abandons a scrub itself). The pan in progress does nothing more until the thumb lifts, and a pan that begins while such a press is down is ignored. `pressesEnded`/`pressesCancelled` clear it: UIKit sends one of them to the responder that got the press's began.

What it does not do: a slide that crosses the dead zone is a swipe, also when a press follows. The scrub stays armed, and Play/Pause or Select commits it, thumb down or lifted. #60 first took such a scrub back when a press came within 0.3 s of the arming, and dropped it for lack of a device log showing a click's roll that far. Two traps if it comes back: cancelling at the press's start and then toggling raced, because `engine.isPaused()` follows mpv's `pause` event and the resume waits behind `PlayerAudioSession` (see `avaudiosession-calls-block-on-the-audio-server`), so decide at the release from the state saved before the scrub. And the arm time must outlive the lift: Play/Pause sits below the clickpad, so the thumb leaves the pad before it presses.

Reasoned, not measured: that the pad maps to roughly the 1920pt screen (the dead zone's scale). The numbers to measure it come from the log, info level, category `tvfocus` (see `TVFocusLog`; on a device, Console.app with info messages shown):
- `remote pan: lifted inside the dead zone, dx dy pt, peak, ms`: how far a resting or settling thumb goes.
- `remote pan: stopped by a press inside the dead zone, ...`: how far a click rolls before the switch.
- `remote pan: horizontal swipe, scrub armed, ..., moves N s` and `vertical swipe, chrome summoned, ...`: swipes at the crossing.
- `remote pan: stopped by a press N ms after it armed the scrub`: a small N on a click with no swipe meant is a click's roll crossing the dead zone, the case for a take-back.

The JS TV controls have no pan handling at all, and Android TV remotes have no touch surface, so neither needs this.

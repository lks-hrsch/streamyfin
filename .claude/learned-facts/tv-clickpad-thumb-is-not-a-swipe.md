# A Thumb on the Siri Remote's Clickpad Is Not a Swipe

**Date**: 2026-11-12, reworked 2026-11-30
**Category**: tv
**Key files**: `modules/mpv-player/ios/NativePlayer/TVRemotePanGate.swift`, `modules/mpv-player/ios/NativePlayer/NativePlayerViewController.swift`, `tests/native/TVRemotePanGateTests.swift`, `scripts/ios/test-tv-remote-pan.sh`

## Detail

The Apple TV player's recognizer mode (zone `.none`: chrome hidden, or a scrub armed) has a `UIPanGestureRecognizer` on the clickpad. It begins after a few points of movement, and a thumb produces that without any intent to swipe: it rests on the clickpad between presses, trembles, rolls as it clicks the centre, slides to the ring's edge. Until the fix, `.began` armed a scrub on the first horizontally leaning movement. Arming pauses and shows the trickplay bar, the roll moved the target, and the press the thumb was making committed it: Play/Pause on an armed scrub seeks and plays, Select seeks. Pausing jumped and played on.

Every pan now goes through `TVRemotePanGate`, and the controller carries out what it answers:
- **Dead zone**: a pan travels `deadZonePoints` of net movement on one axis before it arms a scrub or, vertically, summons the chrome. Net, so a tremble never adds up; there is no time limit, so a slow creep in one direction does cross it eventually. The steps inside it are summed at their own velocity and moved at the crossing, the seconds the old per-step code moved. An armed scrub takes no dead zone.
- **A press stops the pan**: `pressesBegan` reports the thumb's presses (every press `setupRemotePressRecognizers` wires except Menu, which abandons a scrub itself). The pan in progress does nothing more until the thumb lifts. A pan that begins while a press is down is not held back: the dead zone guards it like any other.

What it does not do: a slide that crosses the dead zone is a swipe, also when a press follows. The scrub stays armed, and Play/Pause or Select commits it, thumb down or lifted. A take-back of a scrub armed just before a press was tried and dropped for lack of a device log showing a click's roll that far. Two traps if it comes back: cancelling at the press's start and then toggling raced, because `engine.isPaused()` follows mpv's `pause` event and the resume waits behind `PlayerAudioSession` (see `avaudiosession-calls-block-on-the-audio-server`), so decide at the release from the state saved before the scrub. And the arm time must outlive the lift: Play/Pause sits below the clickpad, so the thumb leaves the pad before it presses.

Reasoned, not measured: that the pad maps to roughly the 1920pt screen (the dead zone's scale), and that presses reach `pressesBegan` while a pan is in progress (on the simulator, which has no touch surface, they arrive before the recognizer's action). The log, info level, category `tvfocus` (see `TVFocusLog`; on a device, Console.app with info messages shown), has the numbers to settle both:
- `remote pan: horizontal swipe, scrub armed, dx dy pt in N ms, moves S s` and `vertical swipe, chrome summoned, ...`: the net travel at the crossing. A long N with no swipe meant is a resting thumb creeping across.
- `remote pan: stopped by a press inside the dead zone, dx dy pt in N ms`: a press arriving during a pan, and how far a click's roll had come. No such line on clicks with a moving thumb means presses do not reach the controller during a pan, and the dead zone is the only guard.
- `remote pan: stopped by a press N ms after it armed the scrub`: a small N on a click with no swipe meant is a click's roll crossing the dead zone, the case for a take-back.

These lines are for that calibration; once a device run has settled the dead zone and the press path, they can go.

The JS TV controls have no pan handling at all, and Android TV remotes have no touch surface, so neither needs this.

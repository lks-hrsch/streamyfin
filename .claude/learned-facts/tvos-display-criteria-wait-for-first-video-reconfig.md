# tvOS Display Criteria Wait for mpv's First Video Reconfig

**Date**: 2026-11-29
**Category**: tv
**Key files**: `modules/mpv-player/ios/MPVLayerRenderer.swift` (`detectHDRMode`), `modules/mpv-player/ios/DisplayCriteria.swift`, `modules/mpv-player/ios/NativePlayer/NativePlayerViewController.swift`, `modules/mpv-player/ios/MpvPlayerView.swift`, `tests/native/DisplayCriteriaTests.swift`, `modules/mpv-player/src/displayCriteria.test.ts`

## Detail

At `MPV_EVENT_FILE_LOADED` mpv's `video-params` is partial: `w` and `h` are there, `gamma`
only sometimes, and `video-params/primaries`, the key the HDR check switches on, was nil in
every HDR10 row of the sample below. A check made there takes the HDR10 or HLG file for SDR,
and the SDR branch cleared the display criteria, which leaves tvOS in the user's default
format (an HDR10 file stays on Dolby Vision, streamyfin/streamyfin#2261). The params were
complete at the first `MPV_EVENT_VIDEO_RECONFIG`, 2 to 18 ms later in those runs, so the
renderer no longer detects at `MPV_EVENT_FILE_LOADED`: it detects on
`MPV_EVENT_VIDEO_RECONFIG` and reports a change once per file and value.

A sample, not a survey (five synthetic clips, one run each):

| Clip | Event | primaries | gamma | container-fps | estimated-vf-fps |
| --- | --- | --- | --- | --- | --- |
| HDR10 mkv | file-loaded | nil | pq | 23.976025 | nil |
| HDR10 mkv | video-reconfig | bt.2020 | pq | 23.976025 | 23.976024 |
| HDR10 ts | file-loaded | nil | nil | 23.976025 | nil |
| HDR10 ts | video-reconfig | bt.2020 | pq | 23.976025 | 23.976024 |
| SDR mkv | video-reconfig | bt.709 | bt.1886 | 25.000000 | 25.000000 |

- The last reconfig of a file has every param nil. Unknown primaries or gamma must mean
  "do nothing", never SDR (`DisplayCriteriaDetector.classifyHDRMode` returns nil when either
  is nil or empty). `PLAYBACK_RESTART` looks again while `!displayCriteriaDetector.hasFrameRate`,
  which covers a gamma or a rate that was still missing at the reconfigs.
- Once both primaries and gamma are present, the transfer function alone decides (`pq` ->
  HDR10, `hlg` -> HLG, anything else -> SDR): PQ on P3 primaries is HDR too, and BT.2020
  with an SDR transfer is SDR. Dolby Vision needs no rule of its own: libplacebo maps it to
  BT.2020 primaries with PQ (with its `dolbyvision` colour matrix), so it is asked for as
  HDR10. Not verified on a device.
- `container-fps` was there at both events in every row; `estimated-vf-fps` was missing at
  `file-loaded` in the HDR10 rows, so it is the fallback, not the first choice. A rate
  outside (0, 240] (or non-finite) is taken as unknown.
- Every report can switch the display, so `DisplayCriteriaDetector.update` deduplicates and
  keeps the first usable rate of the file: `estimated-vf-fps` wobbles and a later reconfig
  may have none.
- Why: `mp_property_vd_imgparams` answers from the filter chain's input params once it has
  them and otherwise from the codec's width and height only. Same in mpv 0.41 (the MPVKit
  fork) and 0.42. For Matroska the input params existed but still had no primaries.
- Probed with desktop mpv 0.42 and software decode on 3 s test patterns, through a Lua
  script that runs after the event was posted. The app reads on the mpv queue after the
  event too, so it races the first decode the same way. Not observed on an Apple TV.

## What is asked for once the range is known

Both tvOS players (the native one and the embedded `MpvPlayerView`, still reached through
the `direct-player` fallbacks) build the format description through
`DisplayFormatDescriptionFactory` in `DisplayCriteria.swift` and always request criteria for
a known video with a rate (or HDR): SDR as a BT.709 description at its frame rate, HDR10,
HLG and Dolby Vision (asked for as HDR10) with theirs. There is no app setting for it. As
far as we know `AVDisplayManager.preferredDisplayCriteria` only changes the display mode
when the user turned on Match Content (Match Dynamic Range, Match Frame Rate) in tvOS
Settings, so that setting is the user's switch, and an app toggle that defaults to off would
hide the fix from the people who already enabled it. Not checked on a device.

The rate is mpv's `container-fps`, then `estimated-vf-fps`, and not the server's
`RealFrameRate` as on Android: the iOS `StreamConfigRecord` has no `contentFrameRate`, and
the embedded view, which has no config record at all, needs a rate from mpv anyway. SDR with
no rate and unknown params leave the display as it is (an apply never resets the display, or
a file swapped in place drops to the default mode until its rate shows up, and a guessed 24
would put 25 fps SDR on judder). HDR with no rate asks for 24, so a rate that shows up later
is a second request and the display may switch twice; accepted, the range matters more.

The native controller asks only between `viewDidAppear` and `viewWillDisappear` (the stream
starts before it is presented, so an early detection waits for `viewDidAppear`, and a late
one must not set what the reset just cleared). Neither player clears `pendingDisplayCriteria`
after applying or resetting, so a view that gets a window back or a controller that appears
again asks once more. The embedded view cannot reset in `deinit` (it has left its window by
then), so it resets in `willMove(toWindow:)` when leaving its window, after a grace delay
and only if it still has the display. A player has it from the moment it is on screen
(`didMoveToWindow`, `viewDidAppear`) as well as when it asks, through one owner both players
share (`DisplayOwner.current`): `router.replace` mounts the next JS player while the old one
is still there, a transcode can take longer than the grace delay to report, and a native
player started within the delay must not have its criteria wiped by the old view's reset.
Whether tvOS honours the SDR description is unconfirmed without an Apple TV.

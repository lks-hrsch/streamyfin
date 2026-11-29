# tvOS Display Criteria Wait for mpv's First Video Reconfig

**Date**: 2026-11-29
**Category**: tv
**Key files**: `modules/mpv-player/ios/MPVLayerRenderer.swift` (`detectHDRMode`), `modules/mpv-player/ios/DisplayCriteriaPolicy.swift`, `tests/native/DisplayCriteriaPolicyTests.swift`, `modules/mpv-player/src/displayCriteria.test.ts`

## Detail

At `MPV_EVENT_FILE_LOADED` mpv's `video-params` is partial: `w` and `h` are there, `gamma`
only sometimes, and `video-params/primaries`, the key the HDR check switches on, was nil in
every HDR10 row of the sample below. A check made there takes the HDR10 or HLG file for SDR,
and the SDR branch cleared the display criteria, which leaves tvOS in the user's default
format (an HDR10 file stays on Dolby Vision, streamyfin/streamyfin#2261). The params were
complete at the first `MPV_EVENT_VIDEO_RECONFIG`, 2 to 18 ms later in those runs, so the
renderer detects there (tvOS only) and reports a change once per file.

A sample, not a survey (five synthetic clips, one run each):

| Clip | Event | primaries | gamma | container-fps | estimated-vf-fps |
| --- | --- | --- | --- | --- | --- |
| HDR10 mkv | file-loaded | nil | pq | 23.976025 | nil |
| HDR10 mkv | video-reconfig | bt.2020 | pq | 23.976025 | 23.976024 |
| HDR10 ts | file-loaded | nil | nil | 23.976025 | nil |
| HDR10 ts | video-reconfig | bt.2020 | pq | 23.976025 | 23.976024 |
| SDR mkv | video-reconfig | bt.709 | bt.1886 | 25.000000 | 25.000000 |

- The last reconfig of a file has every param nil. "Primaries or gamma unknown" must mean
  "do nothing", never SDR (`DisplayCriteriaPolicy.dynamicRange` returns nil for either).
  `PLAYBACK_RESTART` looks again while no rate has been reported, which covers a gamma or a
  rate that was still missing at the reconfigs.
- Classify on the transfer function first (`pq` or `hlg` is HDR whatever the primaries say)
  and on mpv's `dolbyvision` colour matrix: primaries can be unsignalled and guessed, and
  PQ on P3 primaries would read as SDR otherwise, pulling the display out of HDR. Neither is
  verified on a real Dolby Vision profile 5 file.
- `container-fps` was there at both events in every row; `estimated-vf-fps` was missing at
  `file-loaded` in the HDR10 rows, so it is the fallback, not the first choice. A rate
  outside (0, 240] is taken as unknown.
- Every report can switch the display, so the renderer reports once per file and value
  (`DisplayCriteriaPolicy.report`): a file that has a rate keeps it, because
  `estimated-vf-fps` wobbles and a later reconfig may have none.
- Why: `mp_property_vd_imgparams` answers from the filter chain's input params once it has
  them and otherwise from the codec's width and height only. Same in mpv 0.41 (the MPVKit
  fork) and 0.42. For Matroska the input params existed but still had no primaries.
- Probed with desktop mpv 0.42 and software decode on 3 s test patterns, through a Lua
  script that runs after the event was posted. The app reads on the mpv queue after the
  event too, so it races the first decode the same way. Not observed on an Apple TV.
- iOS already reads `video-params/h` at `VIDEO_RECONFIG` on device (`updateDeinterlace`),
  so reconfig is the proven moment for complete params.

# A Stream mpv Cannot Open Is An End-File Error, Or Silence

**Date**: 2026-11-29
**Category**: native-modules
**Key files**: `modules/mpv-player/ios/MPVLayerRenderer.swift`, `modules/mpv-player/ios/MPVLoadOutcome.swift`, `modules/mpv-player/android/src/main/java/expo/modules/mpvplayer/MPVLayerRenderer.kt`, `modules/mpv-player/android/src/main/java/expo/modules/mpvplayer/MpvLoadGenerations.kt`, `constants/Playback.ts`

## Detail

Measured against mpv 0.42 with the ffmpeg http stack (the apps ship 0.41), with a stub Jellyfin shaped HLS server that fails in each way. Issues #2456 (a transcode that fails) and #2495 (a reset connection) were both a spinner that never ended, because neither renderer acted on a failed open.

- **mpv reports a failed open at once, in two shapes.** A direct open (reset, 500 on the playlist, a static file) is one `end-file` with reason `error`. An HLS playlist that cannot be read makes mpv read the `.m3u8` as a plain playlist: `end-file` reason `redirect` (twice), then a `start-file` and an `error` per segment URL, 120 of them for a 120 segment title and about 360 requests, each a transcode request against a real server. So a failure is claimed once per load, and `stop` ends the walk.
- **An open the app aborts is `stop` or `quit`, never `error`.** The iOS renderer's old comment ("error fires during teardown") was wrong, so it dropped the one reason that meant a failed open. Decoder errors were not tried.
- **`redirect` is also legitimate.** A plain playlist pointing at a good stream gives `redirect` and then `file-loaded`. Acting on any `end-file` before `file-loaded` fails it.
- **Android's `END_FILE` carries no reason here.** libmpv-android 1.0.0 dropped it; 1.1.0 passes it to `eventEndFile(reason, error)`, but `MpvEventForwarder` does not hand it on, so the renderer cannot tell the cases apart. It watches the `idle-active` property instead: false through a redirect and through the `stop` that `load()` sends before `loadfile`, true once mpv has given up on every entry. Only count an idle once the latest `loadfile` has returned (`markIssued`), and read the property again, because `load()`'s own `stop` leaves a stale true in the event queue.
- **A server that answers every request slowly gives mpv nothing to report.** No `end-file` and no idle for as long as it walks (120 segments times the delay); mpv's own `network-timeout` (60 s) never trips because every request is answered. Only a timer ends it: `MPV_LOAD_TIMEOUT_MS` (90 s), armed in `load()`, ended by `FILE_LOADED`. A fully silent server is ended by mpv itself at 60 s.
- The `start-file` entry match can fail once a fast failure has ended the entry (the playlist has no `playing` flag), so Android's gate is "the latest load's `loadfile` has returned", not the generation current at `start-file`.

What the two renderers do with that, and where it is thin:

- iOS fails on the first `end-file` error; Android only once mpv is idle, after every playlist entry of an HLS walk has failed. A server that answers each failing segment slowly can make that walk longer than the timeout: 120 entries at 1 s each take 120 s, so the 90 s timer ends it after about 90 requests.
- The Android gate leans on `FILE_LOADED` matching a load. A healthy file whose `start-file` could not be matched to its load (the `playing` flag race above) never marks its load as opened, and the timer would fail it at 90 s. It has not been seen, and the match only fails after a fast failure ended the entry.
- The failure travels as a code (`mpvOpenFailed`, `mpvLoadTimedOut`) in the place of `onError`'s message, like the Cast engine's wire names. JS reads it as an environment error (logged locally, not sent to Sentry) and the overlays show the localized `playbackErrorDetail` for it; any other error is still shown as its own text.

Reproducing it needs no repo code: a small HTTP server answering `master.m3u8`, `main.m3u8` and `hls1/main/N.ts` with 500, a reset or a delay, and `mpv --curl-enabled=no --ytdl=no --osc=no --idle=yes --keep-open=always` with a Lua script that prints `end-file` (reason, `file_error`) and observes `idle-active`.

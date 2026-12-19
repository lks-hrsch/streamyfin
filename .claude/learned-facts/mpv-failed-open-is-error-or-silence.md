# A Stream mpv Cannot Open Is An End-File Error, Or Silence

**Date**: 2026-11-29
**Category**: native-modules
**Key files**: `modules/mpv-player/ios/MPVLayerRenderer.swift`, `modules/mpv-player/ios/MpvLoadFailure.swift`, `modules/mpv-player/android/src/main/java/expo/modules/mpvplayer/MPVLayerRenderer.kt`, `modules/mpv-player/android/src/main/java/expo/modules/mpvplayer/MpvLoadGenerations.kt`, `constants/Playback.ts`

## Detail

Measured against mpv 0.42 with the ffmpeg http stack (the apps ship 0.41), with a stub Jellyfin shaped HLS server that fails in each way (#2456, #2495).

- **mpv reports a failed open at once, in two shapes.** A direct open (reset, 500 on the playlist, a static file) is one `end-file` with reason `error`. An HLS playlist that cannot be read makes mpv read the `.m3u8` as a plain playlist: `end-file` reason `redirect` (twice), then a `start-file` and an `error` per segment URL, 120 of them for a 120 segment title and about 360 requests, each a transcode request against a real server. So iOS reports a load's failure once (`MpvLoadFailure.claim`) and sends `stop`, which ends the walk.
- **An open the app aborts is `stop` or `quit`, never `error`.** `redirect` is also legitimate: a plain playlist pointing at a good stream gives `redirect` and then `file-loaded`.
- **Android gets no end reason**, so it waits for `MPV_EVENT_IDLE` (`MpvLoadGenerations.onIdle`), which comes once mpv has given up on every entry, after the whole walk.
- **A server that answers every request slowly gives mpv nothing to report.** No `end-file` and no idle for as long as it walks, and mpv's own `network-timeout` (60 s) never trips because every request is answered. Only a timer ends it: `MPV_LOAD_TIMEOUT_MS` (90 s), armed once `loadfile` is out. It gives up only when `track-list/count` is 0: a file with tracks did open, and matching `file-loaded` to its load can miss. iOS also skips a load that reached `file-loaded`: without `keep-open` a finished file is unloaded and lists no tracks.
- **One message is the whole contract with JS.** Both renderers send "mpv could not load the media" (`MPV_LOAD_FAILED_MESSAGE`), and `isEnvironmentError` matches it exactly to keep it out of Sentry. Reword it on one side only and every failed open is reported again; `constants/Playback.test.ts` pins the copies. iOS sends it for an `end-file` error after the file opened too, so those are not reported either.

Reproducing it needs no repo code: a small HTTP server answering `master.m3u8`, `main.m3u8` and `hls1/main/N.ts` with 500, a reset or a delay, and `mpv --curl-enabled=no --ytdl=no --osc=no --idle=yes --keep-open=always` with a Lua script that prints `end-file` (reason, `file_error`) and observes `idle-active`.

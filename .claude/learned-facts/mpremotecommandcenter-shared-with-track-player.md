# The Remote Command Center Is Shared With react-native-track-player

**Date**: 2026-12-12
**Category**: native-modules
**Key files**: `modules/mpv-player/ios/MPVNowPlayingManager.swift`, `services/PlaybackService.ts`, `providers/MusicPlayerProvider.tsx`, `node_modules/react-native-track-player/ios/SwiftAudioEx/Sources/SwiftAudioEx/RemoteCommandController/RemoteCommandController.swift`

## Detail

The video player's lock screen and headset commands (`MPVNowPlayingManager`) and the music player's
(react-native-track-player, RNTP) sit on the same `MPRemoteCommandCenter.shared()` commands: play,
pause, toggle, skip, change position. Three things follow, none of them visible from either side alone:

- A command delivers each event to every target on it. A headset press or a lock screen scrub during
  a video also reaches RNTP, which forwards it to `services/PlaybackService.ts`; a paused queue
  started beside the video and a scrub moved the song to the video's position (#442). The handlers
  answer only on Android and, on iOS, outside a video (`isVideoSessionOpen()`).
- `removeTarget(nil)` removes the targets of every module, not ours. The video's cleanup used it and
  left the music's headset and lock screen controls dead until its next track loaded. Keep the token
  `addTarget` returns and remove that.
- RNTP does the same to us: its `enableCommand` calls `removeTarget` with the token it stored, which is
  nil the first time, so enabling its commands while a video is open wipes the video's targets
  (`RemoteCommandController.swift:47-50`). The music player is set up before a video in the normal
  order; nothing in the app sets it up during one.

`MPVNowPlayingManager.clear()` also nils `nowPlayingInfo`, so a paused queue may show no lock screen
entry after a video closes. Not checked on a device.

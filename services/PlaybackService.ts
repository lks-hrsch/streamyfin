import { Platform } from "react-native";
import TrackPlayer, { Event } from "react-native-track-player";
import {
  applyMusicNormalization,
  setMusicNormalizationTrack,
} from "@/services/MusicNormalization";
import { isVideoSessionOpen } from "@/utils/videoSession";

// iOS: the command center is shared with the video player, so a headset press
// or a lock screen scrub during a video lands here too. A paused queue would
// start beside the video, a playing one would be paused along with it, and the
// song would be moved to the video's position (#442). Android's notification
// buttons are the music session's own and the video has a session of its own
// there, so a press that arrives is meant for the music.
const forMusic = () => Platform.OS !== "ios" || !isVideoSessionOpen();

export const PlaybackService = async () => {
  TrackPlayer.addEventListener(Event.RemotePlay, () => {
    if (forMusic()) TrackPlayer.play();
  });

  TrackPlayer.addEventListener(Event.RemotePause, () => {
    if (forMusic()) TrackPlayer.pause();
  });

  TrackPlayer.addEventListener(Event.RemoteNext, () => {
    if (forMusic()) TrackPlayer.skipToNext();
  });

  TrackPlayer.addEventListener(Event.RemotePrevious, () => {
    if (forMusic()) TrackPlayer.skipToPrevious();
  });

  TrackPlayer.addEventListener(Event.RemoteSeek, (event) => {
    if (forMusic()) TrackPlayer.seekTo(event.position);
  });

  TrackPlayer.addEventListener(Event.RemoteStop, () => {
    if (forMusic()) TrackPlayer.reset();
  });

  // Volume normalization is driven from here and not from a component: this
  // service lives as long as the player, and Android keeps playing the queue
  // after the app is swiped away and the React tree is gone.
  TrackPlayer.addEventListener(Event.PlaybackActiveTrackChanged, (event) => {
    if (event.track) setMusicNormalizationTrack(event.track);
  });

  // After a failure iOS builds a new native player, which starts at full
  // volume, and resuming the same track raises no track change to set it from.
  TrackPlayer.addEventListener(Event.PlaybackState, applyMusicNormalization);
};

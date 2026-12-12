import { Platform } from "react-native";
import TrackPlayer, { Event } from "react-native-track-player";
import {
  applyMusicNormalization,
  setMusicNormalizationTrack,
} from "@/services/MusicNormalization";
import { isVideoSessionOpen } from "@/utils/videoSession";

export const PlaybackService = async () => {
  // iOS: the command center is shared with the video player, so a headset
  // press during a video lands here too. A paused queue would start beside the
  // video, and a playing one would be paused along with it (#442). Android's
  // notification buttons are the music session's own and the video has a
  // session of its own there, so a press that arrives is meant for the music.
  TrackPlayer.addEventListener(Event.RemotePlay, () => {
    if (Platform.OS !== "ios" || !isVideoSessionOpen()) TrackPlayer.play();
  });

  TrackPlayer.addEventListener(Event.RemotePause, () => {
    if (Platform.OS !== "ios" || !isVideoSessionOpen()) TrackPlayer.pause();
  });

  TrackPlayer.addEventListener(Event.RemoteNext, () =>
    TrackPlayer.skipToNext(),
  );

  TrackPlayer.addEventListener(Event.RemotePrevious, () =>
    TrackPlayer.skipToPrevious(),
  );

  TrackPlayer.addEventListener(Event.RemoteSeek, (event) =>
    TrackPlayer.seekTo(event.position),
  );

  TrackPlayer.addEventListener(Event.RemoteStop, () => TrackPlayer.reset());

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

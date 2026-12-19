import { Platform } from "react-native";
import TrackPlayer, { Event, State } from "react-native-track-player";
import {
  getAudiobookJumpSeconds,
  handleAudiobookPlaybackState,
  handleAudiobookProgress,
  handleAudiobookRemoteJump,
  handleAudiobookRemotePause,
  handleAudiobookRemotePlay,
  handleAudiobookRemoteSeek,
  handleAudiobookRemoteSkip,
  handleAudiobookRemoteStop,
  handleAudiobookTrackChanged,
} from "@/services/AudiobookPlayback";
import { getAudioOwner } from "@/services/audioOwner";
import {
  applyMusicNormalization,
  setMusicNormalizationTrack,
} from "@/services/MusicNormalization";
import {
  noteNativeQueueRanOut,
  pauseNative,
  playNative,
} from "@/utils/music/nativePlay";
import { isVideoSessionOpen } from "@/utils/videoSession";

// A spec's double of the module may not carry the enum.
const PLAYING = State?.Playing ?? "playing";
const STALLED = [State?.Buffering ?? "buffering", State?.Loading ?? "loading"];

const playingBook = () => getAudioOwner() === "audiobook";

// iOS: the command center is shared with the video player, so a headset press
// or a lock screen scrub during a video lands here too, for music and
// audiobooks alike. A paused queue would start beside the video, a playing one
// would be paused along with it, and audio would be moved to the video's
// position (#442). Android's notification buttons belong to the audio session
// and the video has a session of its own there, so a press that arrives is
// meant for audio.
const forAudio = () => Platform.OS !== "ios" || !isVideoSessionOpen();

export const PlaybackService = async () => {
  TrackPlayer.addEventListener(Event.RemotePlay, () => {
    if (!forAudio()) return;
    return playingBook() ? handleAudiobookRemotePlay() : playNative();
  });

  TrackPlayer.addEventListener(Event.RemotePause, () => {
    if (!forAudio()) return;
    return playingBook() ? handleAudiobookRemotePause() : pauseNative();
  });

  // A book's parts are queued natively, so next and previous would jump a
  // whole file: they move by chapter instead.
  TrackPlayer.addEventListener(Event.RemoteNext, () => {
    if (!forAudio()) return;
    return playingBook()
      ? handleAudiobookRemoteSkip("next")
      : TrackPlayer.skipToNext();
  });

  TrackPlayer.addEventListener(Event.RemotePrevious, () => {
    if (!forAudio()) return;
    return playingBook()
      ? handleAudiobookRemoteSkip("previous")
      : TrackPlayer.skipToPrevious();
  });

  // Jumps are a book's buttons; a jump that reaches music moves its track.
  // A headset or car key on Android sends one with no event: a book moves by
  // its own jump, music, which has none, stays where it is.
  TrackPlayer.addEventListener(Event.RemoteJumpForward, (event) => {
    if (!forAudio()) return;
    if (playingBook()) {
      handleAudiobookRemoteJump(
        event?.interval ?? getAudiobookJumpSeconds("forward"),
      );
    } else if (event?.interval) TrackPlayer.seekBy(event.interval);
  });

  TrackPlayer.addEventListener(Event.RemoteJumpBackward, (event) => {
    if (!forAudio()) return;
    if (playingBook()) {
      handleAudiobookRemoteJump(
        -(event?.interval ?? getAudiobookJumpSeconds("backward")),
      );
    } else if (event?.interval) TrackPlayer.seekBy(-event.interval);
  });

  TrackPlayer.addEventListener(Event.RemoteSeek, (event) => {
    if (!forAudio()) return;
    return playingBook()
      ? handleAudiobookRemoteSeek(event.position)
      : TrackPlayer.seekTo(event.position);
  });

  TrackPlayer.addEventListener(Event.RemoteStop, () => {
    if (!forAudio()) return;
    return playingBook() ? handleAudiobookRemoteStop() : TrackPlayer.reset();
  });

  // Volume normalization is driven from here and not from a component: this
  // service lives as long as the player, and Android keeps playing the queue
  // after the app is swiped away and the React tree is gone. The audiobook
  // sleep timer is driven from here for the same reason.
  TrackPlayer.addEventListener(Event.PlaybackActiveTrackChanged, (event) => {
    if (event.track) setMusicNormalizationTrack(event.track);
    handleAudiobookTrackChanged(event.index);
  });

  // After a failure iOS builds a new native player, which starts at full
  // volume, and resuming the same track raises no track change to set it from.
  TrackPlayer.addEventListener(Event.PlaybackState, (event) => {
    if (event?.state === PLAYING) noteNativeQueueRanOut(false);
    applyMusicNormalization();
    handleAudiobookPlaybackState(
      event?.state === PLAYING,
      STALLED.includes(event?.state),
    );
  });

  // iOS can say paused at the end of its queue: Play learns of that end here.
  TrackPlayer.addEventListener(Event.PlaybackQueueEnded, () =>
    noteNativeQueueRanOut(true),
  );

  // Only sent while an audiobook plays: it sets the report interval.
  TrackPlayer.addEventListener(Event.PlaybackProgressUpdated, (event) =>
    handleAudiobookProgress(event),
  );
};

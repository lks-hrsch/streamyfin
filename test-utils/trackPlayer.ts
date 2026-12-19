import { useEffect, useState } from "react";

/**
 * `react-native-track-player`, which is installed from GitHub without its built
 * `lib/`. There is no file for Jest to resolve, so the spec mocks it with
 * `{ virtual: true }`.
 */
export const trackPlayerModule = {
  __esModule: true,
  Capability: {},
  RepeatMode: { Off: 0, Track: 1, Queue: 2 },
  default: {
    setupPlayer: async () => undefined,
    updateOptions: async () => undefined,
    setRepeatMode: async () => undefined,
    setVolume: async () => undefined,
    play: async () => undefined,
    pause: async () => undefined,
    seekTo: async () => undefined,
    seekBy: async () => undefined,
    getPlaybackState: async () => ({ state: "paused" }),
    getProgress: async () => ({ position: 0, duration: 0, buffered: 0 }),
    getQueue: async () => [],
    getActiveTrackIndex: async () => 0,
    getActiveTrack: async () => undefined,
    reset: async () => {},
    add: async () => 0,
    skip: async () => {},
    skipToNext: async () => {},
    skipToPrevious: async () => {},
  },
};

/**
 * Extended `react-native-track-player` double with hooks and events.
 * `useProgress` polls on an interval like the real native hook and advances
 * playback position per mount from 0.
 */
export const pollingTrackPlayerModule = {
  ...trackPlayerModule,
  Event: {
    PlaybackActiveTrackChanged: "playback-active-track-changed",
    PlaybackError: "playback-error",
  },
  State: { Playing: "playing" },
  useProgress: (interval: number) => {
    const [progress, setProgress] = useState({ position: 0, duration: 0 });
    useEffect(() => {
      const id = setInterval(
        () =>
          setProgress((prev) => ({
            position: prev.position + 1,
            duration: 300,
          })),
        interval,
      );
      return () => clearInterval(id);
    }, [interval]);
    return progress;
  },
  usePlaybackState: () => ({ state: "none" }),
  // What the library derives from the state above: a player holding nothing.
  useIsPlaying: () => ({ playing: false, bufferingDuringPlay: false }),
  useActiveTrack: () => undefined,
  default: {
    ...trackPlayerModule.default,
    addEventListener: () => ({ remove: () => {} }),
  },
};

type Listener = (event?: unknown) => void;

/**
 * Extended double for the playback service, which registers its handlers with
 * `addEventListener` and is driven by firing them. The listeners land in the
 * object the spec passes in, which it owns so that `jest.resetModules()` cannot
 * leave it holding a stale copy.
 */
export const listeningTrackPlayerModule = (
  listeners: Record<string, Listener>,
  player: Record<string, unknown> = {},
) => ({
  ...trackPlayerModule,
  Event: {
    RemotePlay: "remote-play",
    RemotePause: "remote-pause",
    RemoteNext: "remote-next",
    RemotePrevious: "remote-previous",
    RemoteJumpForward: "remote-jump-forward",
    RemoteJumpBackward: "remote-jump-backward",
    RemoteSeek: "remote-seek",
    RemoteStop: "remote-stop",
    PlaybackActiveTrackChanged: "playback-active-track-changed",
    PlaybackState: "playback-state",
    PlaybackQueueEnded: "playback-queue-ended",
    PlaybackProgressUpdated: "playback-progress-updated",
  },
  State: {
    Ended: "ended",
    Playing: "playing",
    Paused: "paused",
    Buffering: "buffering",
    Loading: "loading",
  },
  default: {
    ...trackPlayerModule.default,
    ...player,
    addEventListener: (event: string, listener: Listener) => {
      listeners[event] = listener;
      return { remove: () => {} };
    },
  },
});

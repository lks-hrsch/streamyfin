import { stubReactNative } from "@/test-utils/reactNative";
import { enterVideoSession } from "@/utils/videoSession";

type Listener = (event?: unknown) => void;

const mockListeners: Record<string, Listener> = {};

// The shared double, plus the one thing this service needs of it: the
// listeners it registers, to fire the way the headset does.
jest.mock(
  "react-native-track-player",
  () => {
    const { trackPlayerModule } = jest.requireActual(
      "@/test-utils/trackPlayer",
    );
    return {
      ...trackPlayerModule,
      default: {
        ...trackPlayerModule.default,
        addEventListener: (event: string, listener: Listener) => {
          mockListeners[event] = listener;
          return { remove: () => {} };
        },
      },
      Event: {
        RemotePlay: "remote-play",
        RemotePause: "remote-pause",
        RemoteNext: "remote-next",
        RemotePrevious: "remote-previous",
        RemoteSeek: "remote-seek",
        RemoteStop: "remote-stop",
        PlaybackActiveTrackChanged: "playback-active-track-changed",
        PlaybackState: "playback-state",
      },
    };
  },
  { virtual: true },
);

const TrackPlayer = require("react-native-track-player").default;
const play = jest.spyOn(TrackPlayer, "play");
const pause = jest.spyOn(TrackPlayer, "pause");

let leaveVideo: (() => void) | undefined;

beforeEach(async () => {
  stubReactNative({ OS: "ios" });
  const { PlaybackService } = require("@/services/PlaybackService");
  await PlaybackService();
});

// Module state: a failed spec must not leave its video open for the next.
afterEach(() => {
  leaveVideo?.();
  leaveVideo = undefined;
});

// The command center is shared: a headset press during a video also reaches
// the music player's targets (#442). With a paused queue loaded, the press
// that paused the video resumed the music beside it.
describe("headset buttons on iOS", () => {
  test("play and pause drive the music while no video is open", () => {
    mockListeners["remote-play"]();
    mockListeners["remote-pause"]();

    expect(play).toHaveBeenCalledTimes(1);
    expect(pause).toHaveBeenCalledTimes(1);
  });

  test("play and pause leave the music alone while a video is open", () => {
    leaveVideo = enterVideoSession();

    mockListeners["remote-play"]();
    mockListeners["remote-pause"]();

    expect(play).not.toHaveBeenCalled();
    expect(pause).not.toHaveBeenCalled();
  });

  test("drive the music again once the video is closed", () => {
    enterVideoSession()();

    mockListeners["remote-play"]();

    expect(play).toHaveBeenCalledTimes(1);
  });
});

// Android's notification buttons are the music session's own, and a video has
// a session of its own there, so a press that reaches this service was meant
// for the music.
describe("notification buttons on Android", () => {
  test("play and pause still drive the music while a video is open", () => {
    stubReactNative({ OS: "android" });
    leaveVideo = enterVideoSession();

    mockListeners["remote-play"]();
    mockListeners["remote-pause"]();

    expect(play).toHaveBeenCalledTimes(1);
    expect(pause).toHaveBeenCalledTimes(1);
  });
});

import { enterVideoSession } from "@/utils/videoSession";

type Listener = (event?: unknown) => void;

const mockListeners: Record<string, Listener> = {};
const mockPlay = jest.fn(async () => {});
const mockPause = jest.fn(async () => {});

// Virtual: the package is installed from git without its built entry point,
// which Metro never needs and Jest cannot resolve.
jest.mock(
  "react-native-track-player",
  () => ({
    __esModule: true,
    default: {
      play: () => mockPlay(),
      pause: () => mockPause(),
      setVolume: async () => {},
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
  }),
  { virtual: true },
);

let leaveVideo: (() => void) | undefined;

beforeEach(async () => {
  mockPlay.mockClear();
  mockPause.mockClear();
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
describe("headset buttons", () => {
  test("play and pause drive the music while no video is open", () => {
    mockListeners["remote-play"]();
    mockListeners["remote-pause"]();

    expect(mockPlay).toHaveBeenCalledTimes(1);
    expect(mockPause).toHaveBeenCalledTimes(1);
  });

  test("play and pause leave the music alone while a video is open", () => {
    leaveVideo = enterVideoSession();

    mockListeners["remote-play"]();
    mockListeners["remote-pause"]();

    expect(mockPlay).not.toHaveBeenCalled();
    expect(mockPause).not.toHaveBeenCalled();
  });

  test("drive the music again once the video is closed", () => {
    enterVideoSession()();

    mockListeners["remote-play"]();

    expect(mockPlay).toHaveBeenCalledTimes(1);
  });
});

import { stubReactNative } from "@/test-utils/reactNative";
import { enterVideoSession } from "@/utils/videoSession";

type Listener = (event?: unknown) => void;

const mockListeners: Record<string, Listener> = {};

// Virtual: the package is installed from git without its built entry point,
// which Metro never needs and Jest cannot resolve.
jest.mock(
  "react-native-track-player",
  () =>
    jest
      .requireActual("@/test-utils/trackPlayer")
      .listeningTrackPlayerModule(mockListeners),
  { virtual: true },
);

const TrackPlayer = require("react-native-track-player").default;

// Each remote command the service answers, with the player call it makes.
const commands = [
  { event: "remote-play", call: jest.spyOn(TrackPlayer, "play") },
  { event: "remote-pause", call: jest.spyOn(TrackPlayer, "pause") },
  { event: "remote-next", call: jest.spyOn(TrackPlayer, "skipToNext") },
  { event: "remote-previous", call: jest.spyOn(TrackPlayer, "skipToPrevious") },
  {
    event: "remote-seek",
    payload: { position: 42 },
    call: jest.spyOn(TrackPlayer, "seekTo"),
  },
  { event: "remote-stop", call: jest.spyOn(TrackPlayer, "reset") },
];

const allEvents = commands.map(({ event }) => event);

const pressEverything = () => {
  for (const { event, payload } of commands) mockListeners[event](payload);
};

/** The commands that made it to the player. */
const reachedPlayer = () =>
  commands
    .filter(({ call }) => call.mock.calls.length > 0)
    .map(({ event }) => event);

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

// The command center is shared: a headset press or a lock screen scrub during
// a video also reaches the music player's targets (#442). With a paused queue
// loaded, the press that paused the video resumed the music beside it, and the
// scrub moved the song to the video's position.
describe("remote commands on iOS", () => {
  test("drive the music while no video is open", () => {
    pressEverything();

    expect(reachedPlayer()).toEqual(allEvents);
    expect(TrackPlayer.seekTo).toHaveBeenCalledWith(42);
  });

  test("leave the music alone while a video is open", () => {
    leaveVideo = enterVideoSession();

    pressEverything();

    expect(reachedPlayer()).toEqual([]);
  });

  test("drive the music again once the video is closed", () => {
    enterVideoSession()();

    pressEverything();

    expect(reachedPlayer()).toEqual(allEvents);
  });
});

// Android's notification buttons are the music session's own, and a video has
// a session of its own there, so a press that reaches this service was meant
// for the music.
describe("remote commands on Android", () => {
  test("drive the music while a video is open", () => {
    stubReactNative({ OS: "android" });
    leaveVideo = enterVideoSession();

    pressEverything();

    expect(reachedPlayer()).toEqual(allEvents);
  });
});

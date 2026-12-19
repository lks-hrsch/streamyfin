import { stubReactNative } from "@/test-utils/reactNative";
import { enterVideoSession } from "@/utils/videoSession";

type Listener = (event?: unknown) => unknown;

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
const { setAudiobookRemoteHandlers } =
  require("@/services/AudiobookPlayback") as typeof import("@/services/AudiobookPlayback");
const { claimAudioOwner, releaseAudioOwner } =
  require("@/services/audioOwner") as typeof import("@/services/audioOwner");

// Each remote command the service answers, with the player call it makes.
const commands = [
  { event: "remote-play", call: jest.spyOn(TrackPlayer, "play") },
  { event: "remote-pause", call: jest.spyOn(TrackPlayer, "pause") },
  { event: "remote-next", call: jest.spyOn(TrackPlayer, "skipToNext") },
  { event: "remote-previous", call: jest.spyOn(TrackPlayer, "skipToPrevious") },
  {
    event: "remote-jump-forward",
    payload: { interval: 15 },
    call: jest.spyOn(TrackPlayer, "seekBy"),
  },
  {
    event: "remote-jump-backward",
    payload: { interval: 15 },
    call: jest.spyOn(TrackPlayer, "seekBy"),
  },
  {
    event: "remote-seek",
    payload: { position: 42 },
    call: jest.spyOn(TrackPlayer, "seekTo"),
  },
  { event: "remote-stop", call: jest.spyOn(TrackPlayer, "reset") },
];

const allEvents = commands.map(({ event }) => event);

const pressEverything = async () => {
  for (const { event, payload } of commands) {
    await mockListeners[event](payload);
  }
};

/** The commands that made it to the player. */
const reachedPlayer = () =>
  commands
    .filter(({ call }) => call.mock.calls.length > 0)
    .map(({ event }) => event);

let leaveVideo: (() => void) | undefined;

beforeEach(async () => {
  stubReactNative({ OS: "ios" });
  releaseAudioOwner("audiobook");
  const { PlaybackService } = require("@/services/PlaybackService");
  await PlaybackService();
});

// Module state: a failed spec must not leave its video open for the next.
afterEach(() => {
  leaveVideo?.();
  leaveVideo = undefined;
  releaseAudioOwner("audiobook");
});

// The command center is shared: a headset press or a lock screen scrub during
// a video also reaches the audio player's targets (#442). With a paused queue
// loaded, the press that paused the video resumed the music beside it, and the
// scrub moved audio to the video's position.
describe("remote commands on iOS", () => {
  test("drive the music while no video is open", async () => {
    await pressEverything();

    expect(reachedPlayer()).toEqual(allEvents);
    expect(TrackPlayer.seekTo).toHaveBeenCalledWith(42);
    expect(TrackPlayer.seekBy.mock.calls).toEqual([[15], [-15]]);
  });

  test("leave the music alone while a video is open", async () => {
    leaveVideo = enterVideoSession();

    await pressEverything();

    expect(reachedPlayer()).toEqual([]);
  });

  test("leave an audiobook alone while a video is open", async () => {
    const handlers = {
      jump: jest.fn(),
      nextChapter: jest.fn(),
      previousChapter: jest.fn(),
      seek: jest.fn(),
      play: jest.fn(),
      pause: jest.fn(),
      stop: jest.fn(),
    };
    setAudiobookRemoteHandlers(handlers);
    claimAudioOwner("audiobook");
    leaveVideo = enterVideoSession();

    await pressEverything();

    expect(reachedPlayer()).toEqual([]);
    for (const handler of Object.values(handlers)) {
      expect(handler).not.toHaveBeenCalled();
    }
  });

  test("drive the music again once the video is closed", async () => {
    enterVideoSession()();

    await pressEverything();

    expect(reachedPlayer()).toEqual(allEvents);
  });
});

// Android's notification buttons belong to the audio session, and a video has
// a session of its own there, so a press that reaches this service was meant
// for audio.
describe("remote commands on Android", () => {
  test("drive the music while a video is open", async () => {
    stubReactNative({ OS: "android" });
    leaveVideo = enterVideoSession();

    await pressEverything();

    expect(reachedPlayer()).toEqual(allEvents);
  });
});

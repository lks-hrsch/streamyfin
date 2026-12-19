import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { AccessibilityInfo, Platform } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { Controls } from "@/components/video-player/controls/Controls";
import { Controls as TVControls } from "@/components/video-player/controls/Controls.tv";
import { CONTROLS_CONSTANTS } from "@/components/video-player/controls/constants";
import { hapticTick } from "@/test-utils/haptic";
import { JotaiQueryWrapper } from "@/test-utils/queryWrapper";
import { makeSharedValue } from "@/test-utils/reanimated";
import { tvSubtitleModalAtom } from "@/utils/atoms/tvSubtitleModal";
import { store } from "@/utils/store";

let mockParams: Record<string, string> = {};
const mockSetParams = jest.fn();
let mockNextItem: BaseItemDto | null = null;
let mockHeaderProps: any = null;
let mockGestureProps: any = null;
let mockSubtitleScaleProps: any = null;
let mockOffline = true;
let mockDownloadedItem: {
  userData: {
    audioStreamIndex: number;
    subtitleStreamIndex: number;
    isTranscoded: boolean;
  };
} | null = null;
/** The downloads on disk, by item id: the next episode's own file and tracks. */
let mockDownloads: Record<string, unknown> = {};

// The native-module doubles test-utils/perfSetup.ts registers for the perf
// spec that renders Controls.
jest.mock(
  "react-native-safe-area-context",
  () => jest.requireActual("react-native-safe-area-context/jest/mock").default,
);
jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
jest.mock(
  "@/providers/JellyfinProvider",
  () =>
    jest.requireActual("@/test-utils/jellyfinProvider").jellyfinProviderModule,
);
jest.mock(
  "@/utils/atoms/api",
  () => jest.requireActual("@/test-utils/jellyfinProvider").apiAtomsModule,
);
jest.mock(
  "expo-router/react-navigation",
  () => jest.requireActual("@/test-utils/expoRouter").reactNavigationModule,
);
jest.mock("@/modules", () => {
  const { viewStub } = jest.requireActual("@/test-utils/viewStub");
  return {
    HeroCarouselView: viewStub("hero-carousel"),
    isHeroCarouselAvailable: () => true,
    BackgroundDownloader: {
      addStartedListener: () => ({ remove: () => {} }),
      addProgressListener: () => ({ remove: () => {} }),
      addCompleteListener: () => ({ remove: () => {} }),
      addErrorListener: () => ({ remove: () => {} }),
      setLiveActivityEnabled: () => {},
    },
  };
});
jest.mock("expo-router", () => ({
  ...jest.requireActual("@/test-utils/expoRouter").expoRouterModule,
  useLocalSearchParams: () => mockParams,
}));
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({
    setParams: mockSetParams,
    replace: jest.fn(),
    push: jest.fn(),
    back: jest.fn(),
  }),
}));
jest.mock("@/providers/OfflineModeProvider", () => ({
  useOfflineMode: () => mockOffline,
}));
jest.mock("@/hooks/usePlaybackManager", () => ({
  usePlaybackManager: () => ({
    nextItem: mockNextItem,
    previousItem: null,
    reportPlaybackProgress: jest.fn(),
    reportPlaybackStopped: jest.fn(),
  }),
}));
jest.mock("@/hooks/useServerVersion", () => ({
  useServerVersion: () => undefined,
}));
// Only to get hold of the next-episode handler Controls builds; the handler
// itself (goToNextItem -> goToItemByUser/goToItemCommon) stays real.
jest.mock("@/components/video-player/controls/HeaderControls", () => ({
  HeaderControls: (props: any) => {
    mockHeaderProps = props;
    return null;
  },
}));
// Same, for the tap that shows and hides the controls.
jest.mock("@/components/video-player/controls/GestureOverlay", () => ({
  GestureOverlay: (props: any) => {
    mockGestureProps = props;
    return null;
  },
}));
// And for the Android subtitle scale's background, which also hides them.
jest.mock("@/components/video-player/controls/dropdown/DropdownView", () => ({
  AndroidSubtitleScaleOverlay: (props: any) => {
    mockSubtitleScaleProps = props;
    return null;
  },
}));
// Same doubles as Controls.perf-test.tsx.
jest.mock(
  "expo-key-event",
  () => jest.requireActual("@/test-utils/playerControlsNative").keyEventModule,
);
jest.mock(
  "react-native-awesome-slider",
  () => jest.requireActual("@/test-utils/playerControlsNative").sliderModule,
);
jest.mock("@/components/video-player/controls/contexts/VideoContext", () => ({
  useVideoContext: () => ({ subtitleTracks: [], audioTracks: [] }),
}));
jest.mock("@/components/video-player/controls/contexts/PlayerContext", () => ({
  usePlayerContext: () => ({
    playerRef: { current: null },
    item: {},
    mediaSource: null,
    isVideoLoaded: true,
    tracksReady: true,
    downloadedItem: mockDownloadedItem,
  }),
  usePlayerControls: () => ({
    getSubtitleTracks: async () => null,
    getAudioTracks: async () => null,
    setSubtitleTrack: () => {},
    setAudioTrack: () => {},
    disableSubtitles: () => {},
  }),
}));
jest.mock(
  "@/providers/NetworkStatusProvider",
  () => jest.requireActual("@/test-utils/appProviders").networkStatusModule,
);
jest.mock("@/providers/DownloadProvider", () => ({
  useDownload: () => ({
    ...jest
      .requireActual("@/test-utils/appProviders")
      .downloadModule.useDownload(),
    getDownloadedItemById: (id: string) => mockDownloads[id],
  }),
}));
jest.mock(
  "@/providers/GlobalModalProvider",
  () => jest.requireActual("@/test-utils/appProviders").globalModalModule,
);
jest.mock("@/hooks/useOrientation", () => ({
  useOrientation: () => ({ isLandscape: false, orientation: 1 }),
}));
jest.mock("@expo/vector-icons", () => ({
  Ionicons: ({ name }: { name: string }) =>
    jest
      .requireActual("react")
      .createElement(jest.requireActual("react-native").Text, null, name),
}));

const RUNTIME = 1440 * 10_000_000;
const video = { Type: "Video" as const, Index: 0, Codec: "h264" };
const audio = {
  Type: "Audio" as const,
  Index: 1,
  Language: "eng",
  Codec: "aac",
};
const subtitle = (Index: number, Language: string) => ({
  Type: "Subtitle" as const,
  Index,
  Language,
  Codec: "subrip",
  DisplayTitle: `${Language} - SUBRIP`,
});
// One release of a show: every episode has the same tracks, subtitles off by
// default.
const release = (Id: string): MediaSourceInfo => ({
  Id,
  Name: "1080p",
  DefaultAudioStreamIndex: 1,
  DefaultSubtitleStreamIndex: -1,
  MediaStreams: [video, audio, subtitle(2, "eng"), subtitle(3, "fre")],
});
const episode = (Id: string): BaseItemDto => ({
  Id,
  Name: Id,
  Type: "Episode",
  SeriesId: "series-1",
  RunTimeTicks: RUNTIME,
  MediaSources: [release(`${Id}-source`)],
});

const controls = (props: Partial<ComponentProps<typeof Controls>> = {}) => (
  <Controls
    item={episode("ep1") as any}
    mediaSource={release("ep1-source") as any}
    isPlaying={true}
    isBuffering={false}
    showControls={true}
    setShowControls={() => {}}
    togglePlay={() => {}}
    play={() => {}}
    pause={() => {}}
    seek={() => {}}
    progress={makeSharedValue(60_000) as any}
    isSeeking={makeSharedValue(false) as any}
    cacheProgress={makeSharedValue(0) as any}
    {...props}
  />
);

const advanceFrom = async (route: Record<string, string>) => {
  mockParams = {
    itemId: "ep1",
    bitrateValue: "",
    playbackPosition: "",
    ...route,
  };
  mockHeaderProps = null;
  await render(controls(), { wrapper: JotaiQueryWrapper });
  await waitFor(() => expect(mockHeaderProps?.nextItem).toBeTruthy());
  mockSetParams.mockClear();
  await act(async () => {
    mockHeaderProps.goToNextItem({ isAutoPlay: true });
  });
  return mockSetParams.mock.calls[0]?.[0] as Record<string, string>;
};

beforeEach(() => {
  mockOffline = true;
  mockDownloadedItem = null;
  mockDownloads = {};
  mockNextItem = episode("ep2");
});

test("TV can turn off subtitles before the track list is ready", async () => {
  const onSubtitleIndexChange = jest.fn();
  await render(
    <TVControls
      item={episode("ep1")}
      mediaSource={release("ep1-source")}
      isPlaying={true}
      showControls={true}
      setShowControls={() => {}}
      togglePlay={() => {}}
      play={() => {}}
      pause={() => {}}
      seek={() => {}}
      progress={makeSharedValue(0) as unknown as SharedValue<number>}
      isSeeking={makeSharedValue(false) as unknown as SharedValue<boolean>}
      cacheProgress={makeSharedValue(0) as unknown as SharedValue<number>}
      subtitleIndex={3}
      onSubtitleIndexChange={onSubtitleIndexChange}
    />,
    { wrapper: JotaiQueryWrapper },
  );
  await fireEvent.press(screen.getByText("text"));

  const sheet = store.get(tvSubtitleModalAtom);
  expect(sheet?.subtitleTracks).toEqual([]);
  await act(async () => sheet?.onDisableSubtitles?.());
  expect(onSubtitleIndexChange).toHaveBeenCalledWith(-1);
});

describe("Controls, moving to the next episode", () => {
  // A download opens with no track in its route: the record says which ones
  // play, and the player shows them. The next episode was handed the route's
  // blank instead, and played without the subtitles the viewer had on.
  test("carries the subtitle a download plays on to the next one", async () => {
    mockDownloadedItem = {
      userData: {
        audioStreamIndex: 1,
        subtitleStreamIndex: 3,
        isTranscoded: false,
      },
    };

    const next = await advanceFrom({
      offline: "true",
      audioIndex: "",
      subtitleIndex: "",
    });

    expect(next).toEqual(
      expect.objectContaining({ itemId: "ep2", subtitleIndex: "3" }),
    );
  });

  test("carries a track picked in the route over the download's", async () => {
    mockDownloadedItem = {
      userData: {
        audioStreamIndex: 1,
        subtitleStreamIndex: 3,
        isTranscoded: false,
      },
    };

    const next = await advanceFrom({
      offline: "true",
      audioIndex: "1",
      subtitleIndex: "-1",
    });

    expect(next).toEqual(
      expect.objectContaining({ itemId: "ep2", subtitleIndex: "-1" }),
    );
  });

  // Online, a blank route is no selection to carry: the next episode starts
  // on its own default.
  test("carries nothing from a blank route online", async () => {
    mockOffline = false;
    mockNextItem = {
      ...episode("ep2"),
      MediaSources: [
        { ...release("ep2-source"), DefaultSubtitleStreamIndex: 2 },
      ],
    };

    const next = await advanceFrom({ audioIndex: "", subtitleIndex: "" });

    expect(next).toEqual(
      expect.objectContaining({ itemId: "ep2", subtitleIndex: "2" }),
    );
  });
  // The next episode was downloaded as the second server version, a remux
  // with an extra audio track: its subtitles are numbered one higher than on
  // the first version, which the carry-over used to be resolved against.
  describe("when the next download is another version", () => {
    const remux: MediaSourceInfo = {
      Id: "ep2-remux",
      Name: "2160p",
      DefaultAudioStreamIndex: 1,
      DefaultSubtitleStreamIndex: -1,
      MediaStreams: [
        video,
        audio,
        { ...audio, Index: 2, Codec: "truehd" },
        subtitle(3, "eng"),
        subtitle(4, "fre"),
      ],
    };

    beforeEach(() => {
      mockNextItem = {
        ...episode("ep2"),
        MediaSources: [release("ep2-source"), remux],
      };
    });

    test("resolves the carry-over on the file it plays", async () => {
      mockDownloadedItem = {
        userData: {
          audioStreamIndex: 1,
          subtitleStreamIndex: 3,
          isTranscoded: false,
        },
      };
      mockDownloads = {
        ep2: {
          mediaSource: remux,
          userData: {
            audioStreamIndex: 1,
            subtitleStreamIndex: 3,
            isTranscoded: false,
          },
        },
      };

      const next = await advanceFrom({
        offline: "true",
        audioIndex: "",
        subtitleIndex: "",
      });

      expect(next).toEqual(
        expect.objectContaining({
          mediaSourceId: "ep2-remux",
          subtitleIndex: "4",
        }),
      );
    });

    // Nothing names the episode playing's tracks, so nothing carries over:
    // the file plays the tracks its download recorded.
    test("keeps the tracks the download recorded when nothing carries over", async () => {
      mockDownloads = {
        ep2: {
          mediaSource: remux,
          userData: {
            audioStreamIndex: 2,
            subtitleStreamIndex: 4,
            isTranscoded: false,
          },
        },
      };

      const next = await advanceFrom({
        offline: "true",
        audioIndex: "",
        subtitleIndex: "",
      });

      expect(next).toEqual(
        expect.objectContaining({
          mediaSourceId: "ep2-remux",
          audioIndex: "2",
          subtitleIndex: "4",
        }),
      );
    });
  });
});

// #1922: the controls stayed up until the next tap, because Controls handed the
// timer `disabled: true`. The timer follows the native chrome's canAutoHide:
// it runs only while playing, and not while buffering.
describe("Controls, hiding on their own", () => {
  const setShowControls = jest.fn();
  const hidden = () => expect(setShowControls).toHaveBeenCalledWith(false);
  const kept = () => expect(setShowControls).not.toHaveBeenCalledWith(false);
  const show = (props: Partial<ComponentProps<typeof Controls>> = {}) =>
    render(controls({ setShowControls, ...props }), {
      wrapper: JotaiQueryWrapper,
    });
  const wait = (ms: number) =>
    act(async () => {
      jest.advanceTimersByTime(ms);
    });

  beforeEach(() => {
    jest.useFakeTimers();
    // A handle from an earlier render would pass a spec on a stale closure.
    mockGestureProps = null;
    mockSubtitleScaleProps = null;
  });
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe("on Android", () => {
    beforeEach(() => jest.replaceProperty(Platform, "OS", "android"));

    test("hide after the timeout while playing", async () => {
      await show();

      await wait(CONTROLS_CONSTANTS.TIMEOUT);

      hidden();
    });

    test("stay up until the timeout is over", async () => {
      await show();

      await wait(CONTROLS_CONSTANTS.TIMEOUT - 1);

      kept();
    });

    test("stay up while paused", async () => {
      await show({ isPlaying: false });

      await wait(CONTROLS_CONSTANTS.TIMEOUT * 5);

      kept();
    });

    test("stay up while buffering", async () => {
      await show({ isBuffering: true });

      await wait(CONTROLS_CONSTANTS.TIMEOUT * 5);

      kept();
    });

    // The pause lands inside a countdown that is already running.
    test("stay up when playback pauses mid-countdown", async () => {
      const screen = await show();
      await wait(CONTROLS_CONSTANTS.TIMEOUT - 1);

      await screen.rerender(controls({ setShowControls, isPlaying: false }));
      await wait(CONTROLS_CONSTANTS.TIMEOUT * 5);

      kept();
    });

    test("hide without a haptic tick: nobody touched the phone", async () => {
      await show();

      await wait(CONTROLS_CONSTANTS.TIMEOUT);

      hidden();
      expect(hapticTick).not.toHaveBeenCalled();
    });

    // A speed hold is a long press on the picture: it does not pause, buffer
    // or touch the bottom bar. Hiding the controls under it swaps the pressed
    // scrim for another view and ends the hold with the finger still down.
    test("stay up while a speed hold is on", async () => {
      await show();

      await act(async () => mockGestureProps.onHoldSpeedStart());
      await wait(CONTROLS_CONSTANTS.TIMEOUT * 5);

      kept();
    });

    test("hide a timeout after the speed hold ends", async () => {
      await show();
      await act(async () => mockGestureProps.onHoldSpeedStart());
      await wait(CONTROLS_CONSTANTS.TIMEOUT * 5);

      await act(async () => mockGestureProps.onHoldSpeedEnd());
      await wait(CONTROLS_CONSTANTS.TIMEOUT - 1);
      kept();
      await wait(1);

      hidden();
    });

    // The overlay ends the hold whenever the end handler it was given is
    // replaced, so starting one must not replace it.
    test("keep the same end handler when a speed hold starts", async () => {
      await show();
      const end = mockGestureProps.onHoldSpeedEnd;

      await act(async () => mockGestureProps.onHoldSpeedStart());

      expect(mockGestureProps.onHoldSpeedEnd).toBe(end);
    });

    // Any touch on the player is the viewer still there, not only one on the
    // bottom bar. The capture phase sees it before a child claims it.
    test("hide a timeout after the last touch anywhere", async () => {
      const screen = await show();
      await wait(CONTROLS_CONSTANTS.TIMEOUT - 1);

      let claimed: unknown;
      await act(async () => {
        claimed = screen.root?.props.onStartShouldSetResponderCapture();
      });
      await wait(CONTROLS_CONSTANTS.TIMEOUT - 1);
      kept();
      await wait(1);

      hidden();
      // Returning true would take the touch from the button under it.
      expect(claimed).toBe(false);
    });

    // The brightness and volume sliders sit in the centre view, which fades
    // with the rest. A slow drag on one outlasted the timeout: the slider went
    // out from under the finger while the drag still set the level. A drag
    // holds the timer, as one on the progress bar does. CenterControls draws
    // brightness first, then volume; the progress bar comes after both.
    describe.each([
      ["brightness", 0],
      ["volume", 1],
    ])("while the %s slider is dragged", (_slider, index) => {
      const drag = (
        screen: Awaited<ReturnType<typeof show>>,
        phase: "slidingStart" | "slidingComplete",
      ) =>
        act(async () => {
          fireEvent(screen.getAllByTestId("slider")[index], phase);
        });

      test("stay up", async () => {
        const screen = await show();

        await drag(screen, "slidingStart");
        await wait(CONTROLS_CONSTANTS.TIMEOUT * 5);

        kept();
      });

      test("hide a timeout after the drag ends", async () => {
        const screen = await show();
        await drag(screen, "slidingStart");
        await wait(CONTROLS_CONSTANTS.TIMEOUT * 5);

        await drag(screen, "slidingComplete");
        await wait(CONTROLS_CONSTANTS.TIMEOUT - 1);
        kept();
        await wait(1);

        hidden();
      });
    });

    // A second finger on the player while the first still drags.
    test("stay up when another touch lands mid-drag", async () => {
      const screen = await show();
      await act(async () => {
        fireEvent(screen.getAllByTestId("slider")[0], "slidingStart");
      });

      await act(async () => {
        screen.root?.props.onStartShouldSetResponderCapture();
      });
      await wait(CONTROLS_CONSTANTS.TIMEOUT * 5);

      kept();
    });

    // TalkBack sends clicks, not touches: nothing restarts the countdown while
    // its user explores the controls, and nothing brings hidden ones back.
    describe("with a screen reader", () => {
      const screenReader = (enabled: boolean) => {
        let change: (enabled: boolean) => void = () => {};
        const remove = jest.fn();
        jest
          .spyOn(AccessibilityInfo, "isScreenReaderEnabled")
          .mockResolvedValue(enabled);
        jest
          .spyOn(AccessibilityInfo, "addEventListener")
          .mockImplementation((event, handler) => {
            if (event === "screenReaderChanged") change = handler as any;
            return { remove } as any;
          });
        return {
          remove,
          turn: (on: boolean) => act(async () => change(on)),
        };
      };

      test("stay up", async () => {
        screenReader(true);
        await show();

        await wait(CONTROLS_CONSTANTS.TIMEOUT * 5);

        kept();
      });

      test("stay up when it is turned on mid-countdown", async () => {
        const reader = screenReader(false);
        await show();
        await wait(CONTROLS_CONSTANTS.TIMEOUT - 1);

        await reader.turn(true);
        await wait(CONTROLS_CONSTANTS.TIMEOUT * 5);

        kept();
      });

      test("hide a timeout after it is turned off", async () => {
        const reader = screenReader(true);
        await show();
        await wait(CONTROLS_CONSTANTS.TIMEOUT * 5);

        await reader.turn(false);
        await wait(CONTROLS_CONSTANTS.TIMEOUT - 1);
        kept();
        await wait(1);

        hidden();
      });

      test("stop listening when the player closes", async () => {
        const reader = screenReader(false);
        const screen = await show();

        await screen.unmount();

        expect(reader.remove).toHaveBeenCalled();
      });
    });

    // Paused for a while, then resumed: the timeout counts from the resume.
    test("hide a timeout after playback resumes", async () => {
      const screen = await show({ isPlaying: false });
      await wait(CONTROLS_CONSTANTS.TIMEOUT * 5);

      await screen.rerender(controls({ setShowControls }));
      await wait(CONTROLS_CONSTANTS.TIMEOUT - 1);
      kept();
      await wait(1);

      hidden();
    });
  });

  // The haptic tick answers the viewer's touch: the tap on the picture, and the
  // tap behind the Android subtitle scale. The hide above does not tick.
  describe("on a tap", () => {
    test("show them with a haptic tick", async () => {
      await show({ showControls: false });

      await act(async () => mockGestureProps.onToggleControls());

      expect(setShowControls).toHaveBeenCalledWith(true);
      expect(hapticTick).toHaveBeenCalledTimes(1);
    });

    test("hide them with a haptic tick", async () => {
      await show();

      await act(async () => mockGestureProps.onToggleControls());

      expect(setShowControls).toHaveBeenCalledWith(false);
      expect(hapticTick).toHaveBeenCalledTimes(1);
    });

    test("hide them with a haptic tick from behind the subtitle scale", async () => {
      jest.replaceProperty(Platform, "OS", "android");
      await show();

      await act(async () => mockSubtitleScaleProps.onBackgroundPress());

      expect(setShowControls).toHaveBeenCalledWith(false);
      expect(hapticTick).toHaveBeenCalledTimes(1);
    });
  });

  // The iOS dropdown is a SwiftUI Menu that reports neither opening nor
  // closing, and an open one closes when the controls fade (upstream #1966),
  // so there is nothing to hold the timer on. Pinned until it has a signal.
  test("stay up on iOS, whose open menu closes with them", async () => {
    jest.replaceProperty(Platform, "OS", "ios");
    await show();

    await wait(CONTROLS_CONSTANTS.TIMEOUT * 5);

    kept();
  });
});

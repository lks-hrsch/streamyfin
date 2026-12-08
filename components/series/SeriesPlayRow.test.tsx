import type {
  BaseItemDto,
  MediaSourceInfo,
  UserItemDataDto,
} from "@jellyfin/sdk/lib/generated-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { getDefaultStore } from "jotai";
import type { ReactNode } from "react";
import { GlobalModalProvider } from "@/providers/GlobalModalProvider";
import { apiAtom } from "@/providers/JellyfinProvider";
import { OfflineModeProvider } from "@/providers/OfflineModeProvider";
import {
  clearDownloadedRecords,
  downloadedRecords,
} from "@/test-utils/downloadProvider";
import type { makeApi } from "@/test-utils/jellyfinApi";
import { SeriesPlayRow } from "./SeriesPlayRow";

// The item page's Play button is rendered for real. What crosses into the
// player is what these tests read.
const mockPlayMedia = jest.fn(async (..._args: unknown[]) => {});
jest.mock("@/hooks/usePlayMedia", () => ({
  usePlayMedia: () => mockPlayMedia,
}));
jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
jest.mock(
  "@/providers/JellyfinProvider",
  () =>
    jest.requireActual("@/test-utils/jellyfinProvider").jellyfinProviderModule,
);
// An episode in progress resumes at once, without the resume dialog.
jest.mock("@/utils/atoms/settings", () =>
  jest
    .requireActual("@/test-utils/settings")
    .makeSettingsModule({ showResumeDialog: false }),
);
// Reads an image's colours natively. The series here has no image, so Play
// keeps the default colours.
jest.mock("react-native-image-colors", () => ({ getColors: jest.fn() }));
// The group playback session sits on the native player and the socket. Out
// of a group, Play plays for this device alone.
jest.mock("@/providers/SyncPlayProvider", () => ({
  useSyncPlay: () => ({ enabled: false }),
}));
// The downloads database is file system and native storage; looking a
// download up by id is all this spec needs of it.
jest.mock(
  "@/providers/DownloadProvider",
  () =>
    jest.requireActual("@/test-utils/downloadProvider").downloadProviderModule,
);

const api = getDefaultStore().get(apiAtom) as ReturnType<typeof makeApi>;

const series: BaseItemDto = { Id: "got", Type: "Series", Name: "GoT" };

const source = (id: string, name?: string): MediaSourceInfo => ({
  Id: id,
  Name: name,
  DefaultAudioStreamIndex: 1,
  MediaStreams: [
    { Index: 0, Type: "Video" },
    { Index: 1, Type: "Audio", Language: "eng" },
  ],
});

const episode = (
  id: string,
  index: number,
  userData: Partial<UserItemDataDto> = {},
  extra: Partial<BaseItemDto> = {},
): BaseItemDto => ({
  Id: id,
  Type: "Episode",
  Name: `Episode ${index}`,
  SeriesId: "got",
  ParentIndexNumber: 1,
  IndexNumber: index,
  RunTimeTicks: 36_000_000_000,
  MediaSources: [source(id)],
  UserData: { Key: id, Played: false, ...userData },
  ...extra,
});

const renderRow = (
  episodes: BaseItemDto[] | undefined,
  {
    offline = false,
    isLoading = false,
  }: { offline?: boolean; isLoading?: boolean } = {},
) => {
  const client = new QueryClient({
    defaultOptions: {
      queries: { gcTime: Number.POSITIVE_INFINITY, retry: false },
    },
  });
  // A Jellyfin 12 server, which keeps a resume point per version.
  client.setQueryData(["jellyfin", "serverInfo"], { Version: "12.0.0" });
  return render(
    <SeriesPlayRow item={series} episodes={episodes} isLoading={isLoading} />,
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>
          <OfflineModeProvider isOffline={offline}>
            <GlobalModalProvider>{children}</GlobalModalProvider>
          </OfflineModeProvider>
        </QueryClientProvider>
      ),
    },
  );
};

const pressPlay = () =>
  fireEvent.press(screen.getByLabelText("accessibility.play_button"));

/** What Play handed the player. */
const played = () => {
  expect(mockPlayMedia).toHaveBeenCalledTimes(1);
  return mockPlayMedia.mock.calls[0][0];
};

beforeEach(() => {
  clearDownloadedRecords();
  api.mock.reset();
});

describe("SeriesPlayRow", () => {
  // The phone's series page had no Play of its own: the next episode was a
  // card in Next up, and its own page another press away.
  it("plays the episode the series is at, with its page's tracks", async () => {
    await renderRow([
      episode("e1", 1, { Played: true }),
      episode("e2", 2),
      episode("e3", 3),
    ]);

    expect(screen.getByText("S1:E2 - Episode 2")).toBeTruthy();
    await pressPlay();
    expect(played()).toMatchObject({
      itemId: "e2",
      mediaSourceId: "e2",
      audioIndex: 1,
      subtitleIndex: -1,
      offline: false,
      playbackPositionTicks: 0,
    });
  });

  it("resumes the episode in progress where it stopped", async () => {
    await renderRow([
      episode("e1", 1),
      episode("e2", 2, { PlaybackPositionTicks: 6_000_000_000 }),
    ]);

    expect(screen.getByText("S1:E2 - Episode 2")).toBeTruthy();
    await pressPlay();
    expect(played()).toMatchObject({
      itemId: "e2",
      playbackPositionTicks: 6_000_000_000,
    });
  });

  // A missing episode Jellyfin lists has no file behind it: Play would open
  // a player on a 400.
  it("passes over the placeholders of episodes the library lacks", async () => {
    await renderRow([
      episode("e1", 1, {}, { LocationType: "Virtual", MediaSources: [] }),
      episode("e2", 2),
    ]);

    expect(screen.getByText("S1:E2 - Episode 2")).toBeTruthy();
  });

  // The file holds the tracks it was pulled with only: the server's default
  // index can name a stream the download lacks.
  it("offline, plays a download with the tracks it was pulled with", async () => {
    downloadedRecords.e2 = {
      userData: {
        audioStreamIndex: 3,
        subtitleStreamIndex: 5,
        isTranscoded: false,
      },
    };
    await renderRow([episode("e2", 2)], { offline: true });

    await pressPlay();
    expect(played()).toMatchObject({
      itemId: "e2",
      offline: true,
      audioIndex: 3,
      subtitleIndex: 5,
    });
  });

  // Jellyfin 12 keeps a resume point per version, and the version Play
  // starts is the episode's first, which need not be its primary.
  it("resumes the version it starts where that version stopped", async () => {
    api.mock.onGet(/\/Items\/e2-4k\b/).reply(200, {
      Id: "e2-4k",
      Type: "Episode",
      RunTimeTicks: 36_000_000_000,
      UserData: { Key: "e2-4k", PlaybackPositionTicks: 9_000_000_000 },
    });
    await renderRow([
      episode(
        "e2",
        2,
        { PlaybackPositionTicks: 1_000_000_000 },
        { MediaSources: [source("e2-4k", "4K"), source("e2", "HD")] },
      ),
    ]);

    // An hour long: 45 minutes are left of the 4K cut, not the HD one's 58.
    expect(await screen.findByText(/^45m/)).toBeTruthy();
    await pressPlay();
    expect(played()).toMatchObject({
      itemId: "e2",
      mediaSourceId: "e2-4k",
      playbackPositionTicks: 9_000_000_000,
    });
  });

  // Next up sits below: a row that appeared once the episodes were in
  // pushed it down under the user's thumb.
  it("holds its place while the episodes load", async () => {
    await renderRow(undefined, { isLoading: true });

    expect(screen.getByTestId("series-play-placeholder")).toBeTruthy();
    expect(screen.queryByLabelText("accessibility.play_button")).toBeNull();
  });

  // A placeholder that stayed after a failed load read as a disabled Play.
  it("draws nothing once the episodes failed to load", async () => {
    await renderRow(undefined, { isLoading: false });

    expect(screen.toJSON()).toBeNull();
  });

  it("draws nothing once it is known there is nothing to play", async () => {
    await renderRow([]);
    expect(screen.toJSON()).toBeNull();

    await renderRow([
      episode("e1", 1, {}, { LocationType: "Virtual", MediaSources: [] }),
    ]);
    expect(screen.toJSON()).toBeNull();
  });
});

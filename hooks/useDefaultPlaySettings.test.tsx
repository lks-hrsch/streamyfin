import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client";
import { renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { OfflineModeProvider } from "@/providers/OfflineModeProvider";
import {
  clearDownloadedRecords,
  downloadedRecords,
} from "@/test-utils/downloadProvider";
import { defaultValues, type Settings } from "@/utils/atoms/settings";
import { useDefaultPlayOptions } from "./useDefaultPlaySettings";

// The downloads database is file system and native storage; looking a
// download up by id is all this spec needs of it.
jest.mock(
  "@/providers/DownloadProvider",
  () =>
    jest.requireActual("@/test-utils/downloadProvider").downloadProviderModule,
);

const source: MediaSourceInfo = {
  Id: "episode-1",
  DefaultAudioStreamIndex: 1,
  DefaultSubtitleStreamIndex: 2,
  MediaStreams: [
    { Index: 0, Type: "Video" },
    { Index: 1, Type: "Audio", Language: "eng" },
    { Index: 2, Type: "Subtitle", Language: "eng" },
  ],
};
const episode: BaseItemDto = {
  Id: "episode-1",
  Type: "Episode",
  MediaSources: [source],
};
const settings = defaultValues;

const render = (
  item: BaseItemDto | undefined,
  { offline = false }: { offline?: boolean } = {},
) =>
  renderHook(
    ({ settings }: { settings: Settings }) =>
      useDefaultPlayOptions(item, settings),
    {
      initialProps: { settings },
      wrapper: ({ children }: { children: ReactNode }) => (
        <OfflineModeProvider isOffline={offline}>
          {children}
        </OfflineModeProvider>
      ),
    },
  );

beforeEach(() => {
  clearDownloadedRecords();
});

test("starts an item with its default version, tracks and quality", async () => {
  const { result } = await render(episode);

  expect(result.current).toEqual({
    bitrate: settings.defaultBitrate,
    mediaSource: source,
    audioIndex: 1,
    subtitleIndex: 2,
  });
});

test("turns subtitles off when the version names none", async () => {
  const { result } = await render({
    ...episode,
    MediaSources: [{ ...source, DefaultSubtitleStreamIndex: undefined }],
  });

  expect(result.current.subtitleIndex).toBe(-1);
});

// The file holds the tracks it was pulled with only: the server's default
// index can name a stream the download lacks.
test("offline, plays a download with the tracks it was pulled with", async () => {
  downloadedRecords["episode-1"] = {
    userData: {
      audioStreamIndex: 3,
      subtitleStreamIndex: 5,
      isTranscoded: false,
    },
  };

  const { result } = await render(episode, { offline: true });

  expect(result.current).toMatchObject({ audioIndex: 3, subtitleIndex: 5 });
});

// Records written by 0.51 and older hold 0 for both tracks as a
// placeholder, not a pick (recordedTracks): read raw, an old download
// played the first audio track with the first subtitle on.
test("offline, names no tracks from an old record's placeholders", async () => {
  downloadedRecords["episode-1"] = {
    userData: { audioStreamIndex: 0, subtitleStreamIndex: 0 },
  };

  const { result } = await render(episode, { offline: true });

  expect(result.current).toMatchObject({ audioIndex: 1, subtitleIndex: 2 });
});

test("online, streams with the server's tracks even when downloaded", async () => {
  downloadedRecords["episode-1"] = {
    userData: { audioStreamIndex: 3, subtitleStreamIndex: 5 },
  };

  const { result } = await render(episode);

  expect(result.current).toMatchObject({ audioIndex: 1, subtitleIndex: 2 });
});

// The item page seeds the picks of its track and version buttons from this,
// in an effect keyed on it: a new object on a render that changed nothing
// would put the user's picks back to the defaults.
test("keeps the same options while none of their values change", async () => {
  const { result, rerender } = await render(episode);
  const first = result.current;

  await rerender({ settings: { ...settings } });

  expect(result.current).toBe(first);
});

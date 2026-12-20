import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { ItemContentTV } from "@/components/ItemContent.tv";
import { CACHE, fakeFiles } from "@/test-utils/fileSystem";
import {
  DIRECTORS_CUT,
  THEATRICAL,
  TWO_VERSION_MOVIE,
} from "@/test-utils/mediaVersions";
import { QueryWrapper } from "@/test-utils/queryWrapper";
import {
  addDownloadedSubtitle,
  removeAllSubtitlesForItem,
} from "@/utils/atoms/downloadedSubtitles";
import { tvOptionModalAtom } from "@/utils/atoms/tvOptionModal";
import { tvSubtitleModalAtom } from "@/utils/atoms/tvSubtitleModal";
import { store } from "@/utils/store";

// What Play starts with is what the version switch is about.
const mockPlayMedia = jest.fn();
jest.mock("@/hooks/usePlayMedia", () => ({
  usePlayMedia: () => mockPlayMedia,
}));
jest.mock("@/utils/atoms/settings", () =>
  jest.requireActual("@/test-utils/settings").makeSettingsModule({
    subtitleMode: "Always",
    defaultSubtitleLanguage: { ThreeLetterISOLanguageName: "ger" },
  }),
);
jest.mock("@/providers/JellyfinProvider", () => {
  const { atom } = jest.requireActual("jotai");
  return { apiAtom: atom(null), userAtom: atom(null) };
});
jest.mock(
  "@/providers/DownloadProvider",
  () => jest.requireActual("@/test-utils/appProviders").downloadModule,
);
jest.mock(
  "@/providers/GlobalModalProvider",
  () => jest.requireActual("@/test-utils/appProviders").globalModalModule,
);
jest.mock(
  "@/providers/NetworkStatusProvider",
  () => jest.requireActual("@/test-utils/appProviders").networkStatusModule,
);
jest.mock(
  "@/hooks/useNetworkStatus",
  () => jest.requireActual("@/test-utils/appProviders").networkStatusModule,
);
jest.mock("@/providers/SyncPlayProvider", () => ({
  useSyncPlay: () => ({ enabled: false, playlist: [] }),
}));
jest.mock("@/modules/mpv-player", () => ({
  isNativePlayerPresented: () => false,
}));
jest.mock("@/hooks/useTVThemeMusic", () => ({ useTVThemeMusic: () => {} }));
jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
jest.mock(
  "react-native-drax",
  () => jest.requireActual("@/test-utils/drax").draxModule,
);
jest.mock("react-native-image-colors", () => ({
  getColors: async () => null,
}));

/** A version with one audio track and none marked default. */
const UNMARKED: MediaSourceInfo = {
  Id: "movie-1-web",
  Name: "Web",
  MediaStreams: [{ Type: "Audio", Index: 5, Language: "eng", Codec: "aac" }],
};
const MOVIE: BaseItemDto = {
  ...TWO_VERSION_MOVIE,
  MediaSources: [THEATRICAL, DIRECTORS_CUT, UNMARKED],
};
const SIDECAR = `${CACHE}/streamyfin-subtitles/movie-1_fr.srt`;

const renderPage = (item: BaseItemDto = MOVIE) =>
  render(<ItemContentTV item={item} itemWithSources={item} />, {
    wrapper: QueryWrapper,
  });

/** Presses the option button under `label` until its modal asks for a choice. */
const open = async (label: string, modal: () => unknown) => {
  for (const text of screen.getAllByText(label)) {
    await fireEvent.press(text);
    if (modal()) return;
  }
  throw new Error(`${label} did not open its modal`);
};

const choose = async (label: string, matches: (value: any) => boolean) => {
  store.set(tvOptionModalAtom, null);
  await open(label, () => store.get(tvOptionModalAtom));
  const modal = store.get(tvOptionModalAtom)!;
  const option = modal.options.find((o) => matches(o.value));
  if (!option) throw new Error(`no such option under ${label}`);
  await act(async () => modal.onSelect(option.value));
};
const chooseVersion = (version: MediaSourceInfo) =>
  choose("item_card.video", (value) => value.Id === version.Id);
const chooseAudio = (index: number) =>
  choose("item_card.audio", (value) => value.index === index);

const chooseSubtitle = async (name: string) => {
  store.set(tvSubtitleModalAtom, null);
  await open("item_card.subtitles.label", () => store.get(tvSubtitleModalAtom));
  const picked = store
    .get(tvSubtitleModalAtom)!
    .subtitleTracks.find((t) => t.name === name);
  if (!picked) throw new Error(`no subtitle ${name}`);
  await act(async () => picked.setTrack());
};

/** What pressing Play would start with. */
const played = async () => {
  await fireEvent.press(screen.getByText("common.play"));
  const request = mockPlayMedia.mock.calls.at(-1)![0];
  return {
    version: request.mediaSourceId,
    audio: request.audioIndex,
    subtitle: request.subtitleIndex,
    ...(request.subtitlePath && { file: request.subtitlePath }),
  };
};

beforeEach(() => {
  fakeFiles.clear();
  removeAllSubtitlesForItem("movie-1");
});

describe("ItemContentTV switching the version", () => {
  test("turns on the preferred subtitle language only the new version has", async () => {
    await renderPage();
    expect(await played()).toEqual({
      version: "movie-1",
      audio: 1,
      subtitle: -1,
    });

    await chooseVersion(DIRECTORS_CUT);

    expect(await played()).toEqual({
      version: "movie-1-cut",
      audio: 2,
      subtitle: 4,
    });
  });

  test("drops the old audio index for a version that marks no default", async () => {
    await renderPage();

    await chooseVersion(UNMARKED);

    expect((await played()).audio).toBeUndefined();
  });

  test("takes a picked audio track along, there and back", async () => {
    await renderPage();
    await chooseAudio(2);

    await chooseVersion(DIRECTORS_CUT);
    expect((await played()).audio).toBe(1);

    await chooseVersion(THEATRICAL);
    expect((await played()).audio).toBe(2);
  });

  test("takes a picked subtitle track along, there and back", async () => {
    await renderPage();
    await chooseVersion(DIRECTORS_CUT);
    await chooseSubtitle("English SRT");

    await chooseVersion(THEATRICAL);
    await chooseVersion(DIRECTORS_CUT);

    expect((await played()).subtitle).toBe(3);
  });

  // A saved file belongs to the item: every version lists it.
  test("keeps a picked subtitle file selected", async () => {
    addDownloadedSubtitle({
      id: "fr",
      itemId: "movie-1",
      filePath: SIDECAR,
      name: "French file",
      language: "fre",
      format: "srt",
      source: "opensubtitles",
      downloadedAt: 1,
    });
    fakeFiles.add(SIDECAR);
    await renderPage();
    await chooseSubtitle("French file");

    await chooseVersion(DIRECTORS_CUT);

    expect(await played()).toEqual({
      version: "movie-1-cut",
      audio: 2,
      subtitle: -100,
      file: SIDECAR,
    });
  });

  // A subtitle downloaded to the server refetches the item, and the new file
  // can move the version's other tracks to new indexes.
  test("takes the refetched tracks when the same version is chosen again", async () => {
    const view = await renderPage();
    await chooseVersion(DIRECTORS_CUT);

    const refetched: MediaSourceInfo = {
      ...DIRECTORS_CUT,
      DefaultAudioStreamIndex: 3,
      DefaultSubtitleStreamIndex: 4,
      MediaStreams: [
        { Type: "Subtitle", Index: 0, Language: "fre", IsExternal: true },
        ...DIRECTORS_CUT.MediaStreams!.map((stream) => ({
          ...stream,
          Index: stream.Index! + 1,
        })),
      ],
    };
    const item = { ...MOVIE, MediaSources: [THEATRICAL, refetched] };
    await view.rerender(<ItemContentTV item={item} itemWithSources={item} />);
    await chooseVersion(refetched);

    expect(await played()).toEqual({
      version: "movie-1-cut",
      audio: 3,
      subtitle: 5,
    });
  });

  test("forgets the picks of the item before", async () => {
    const view = await renderPage();
    await chooseAudio(2);

    const next = structuredClone(MOVIE);
    next.Id = "movie-2";
    await view.rerender(<ItemContentTV item={next} itemWithSources={next} />);
    await chooseVersion(DIRECTORS_CUT);

    expect((await played()).audio).toBe(2);
  });
});

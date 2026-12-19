import type { MediaStream } from "@jellyfin/sdk/lib/generated-client/models";
import { remotePlayAtom } from "@/utils/atoms/remotePlayer";
import { effectiveSettingsAtom } from "@/utils/atoms/settings";
import { rememberSeriesTrackFromRow } from "@/utils/seriesTrackMemory";
import { chooseRemoteTrack, type RemoteTrackDeps } from "./remoteTracks";

jest.mock("@/modules/mpv-player/src/cast", () => ({
  setRemoteAudioTrack: jest.fn(async () => undefined),
  setRemoteSubtitleTrack: jest.fn(async () => undefined),
}));
jest.mock("@/modules/mpv-player/src/NativePlayerPresentation", () => ({}));
jest.mock("@/modules/mpv-player/src/RemotePlayerPresentation", () => ({}));
jest.mock("./playOnRemote", () => ({}));
jest.mock("./remoteAutoSubtitle", () => ({}));
jest.mock("@/utils/seriesTrackMemory", () => ({
  rememberSeriesTrackFromRow: jest.fn(),
}));

const sdh: MediaStream = {
  Index: 4,
  Type: "Subtitle",
  Language: "eng",
  Codec: "subrip",
  Title: "SDH",
  DisplayTitle: "English SDH",
  IsForced: false,
  IsHearingImpaired: true,
};
const item = {
  Id: "episode-1",
  Type: "Episode",
  SeriesId: "series-1",
  MediaSources: [{ Id: "source-1", MediaStreams: [sdh] }],
};

const deps = {
  store: {
    get: (atom: unknown) => {
      if (atom === remotePlayAtom)
        return { play: { item, mediaSourceId: "source-1" } };
      if (atom === effectiveSettingsAtom)
        return { rememberSubtitleSelections: true };
      throw new Error("unexpected atom");
    },
  },
  t: (key: string) => key,
} as unknown as RemoteTrackDeps;

// Without the variant the series memory drops the one it held, and the next
// episode can start on another track of the same language.
test("a track picked for the TV is remembered with its variant", async () => {
  await chooseRemoteTrack(deps, "subtitle", 4);

  const { Index, Type, ...variant } = sdh;
  expect(rememberSeriesTrackFromRow).toHaveBeenCalledWith(
    expect.objectContaining({
      kind: "subtitle",
      row: { kind: "server", language: "eng", rankable: variant },
    }),
  );
});

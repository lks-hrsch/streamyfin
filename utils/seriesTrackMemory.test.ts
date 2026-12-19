import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { clearMmkv } from "@/test-utils/mmkv";
import type { TrackMenuRow } from "@/utils/subtitles/trackMenu";
import {
  getSeriesTrackMemory,
  rememberSeriesTrack,
  rememberSeriesTrackFromRow,
} from "./seriesTrackMemory";

const episode = { Id: "e1", Type: "Episode", SeriesId: "s1" } as BaseItemDto;
const on = { rememberAudioSelections: true, rememberSubtitleSelections: true };

const row = (patch: Partial<TrackMenuRow>): TrackMenuRow => ({
  index: 1,
  label: "row",
  selected: false,
  kind: "server",
  requiresReload: false,
  ...patch,
});

beforeEach(clearMmkv);

describe("rememberSeriesTrackFromRow", () => {
  test("stores the language carried on the row", () => {
    // The language travels with the row precisely so this never has to consult
    // a stream list that may have been refetched since the menu was built.
    rememberSeriesTrackFromRow({
      item: episode,
      kind: "subtitle",
      row: row({ language: "swe" }),
      settings: on,
    });
    expect(getSeriesTrackMemory("s1")?.subtitleLang).toBe("swe");
  });

  test("stores an explicit off", () => {
    rememberSeriesTrackFromRow({
      item: episode,
      kind: "subtitle",
      row: row({ kind: "off", index: -1 }),
      settings: on,
    });
    expect(getSeriesTrackMemory("s1")?.subtitleLang).toBe("off");
  });

  test("ignores a sidecar — it has no server-side identity", () => {
    rememberSeriesTrackFromRow({
      item: episode,
      kind: "subtitle",
      row: row({ kind: "sidecar", language: "swe" }),
      settings: on,
    });
    expect(getSeriesTrackMemory("s1")).toBeUndefined();
  });

  test("ignores a burned-in row — it is inert", () => {
    // This row's press does nothing, so it must not rewrite the preference.
    rememberSeriesTrackFromRow({
      item: episode,
      kind: "subtitle",
      row: row({ kind: "burnedIn", language: "tur" }),
      settings: on,
    });
    expect(getSeriesTrackMemory("s1")).toBeUndefined();
  });

  test("stores nothing when the stream had no language", () => {
    rememberSeriesTrackFromRow({
      item: episode,
      kind: "audio",
      row: row({ language: undefined }),
      settings: on,
    });
    expect(getSeriesTrackMemory("s1")).toBeUndefined();
  });

  test("respects the per-kind toggle", () => {
    rememberSeriesTrackFromRow({
      item: episode,
      kind: "audio",
      row: row({ language: "jpn" }),
      settings: { rememberAudioSelections: false },
    });
    expect(getSeriesTrackMemory("s1")).toBeUndefined();
  });

  test("only remembers for episodes", () => {
    rememberSeriesTrackFromRow({
      item: { Id: "m1", Type: "Movie" } as BaseItemDto,
      kind: "audio",
      row: row({ language: "eng" }),
      settings: on,
    });
    expect(getSeriesTrackMemory("s1")).toBeUndefined();
  });

  test("keeps audio and subtitle preferences independent", () => {
    rememberSeriesTrackFromRow({
      item: episode,
      kind: "audio",
      row: row({ language: "jpn" }),
      settings: on,
    });
    rememberSeriesTrackFromRow({
      item: episode,
      kind: "subtitle",
      row: row({ language: "eng" }),
      settings: on,
    });
    expect(getSeriesTrackMemory("s1")).toMatchObject({
      audioLang: "jpn",
      subtitleLang: "eng",
    });
  });
});

describe("the variant of a remembered track", () => {
  const sdh = {
    Language: "eng",
    Codec: "subrip",
    DisplayTitle: "English - SUBRIP - SDH",
    IsHearingImpaired: true,
  };
  const eac3 = { Language: "eng", Codec: "eac3" };

  const press = (kind: "audio" | "subtitle", patch: Partial<TrackMenuRow>) =>
    rememberSeriesTrackFromRow({
      item: episode,
      kind,
      row: row(patch),
      settings: on,
    });

  test("is stored next to the language", () => {
    press("subtitle", { language: "eng", rankable: sdh });
    press("audio", { language: "eng", rankable: eac3 });

    expect(getSeriesTrackMemory("s1")).toMatchObject({
      subtitleLang: "eng",
      subtitleTrack: sdh,
      audioLang: "eng",
      audioTrack: eac3,
    });
  });

  test("a row with no rankable track stores the language only", () => {
    press("subtitle", { language: "eng" });

    expect(getSeriesTrackMemory("s1")?.subtitleLang).toBe("eng");
    expect(getSeriesTrackMemory("s1")?.subtitleTrack).toBeUndefined();
  });

  test("goes when the same kind is remembered by language alone", () => {
    // Or the variant would outlive the pick it described.
    press("subtitle", { language: "eng", rankable: sdh });
    press("audio", { language: "eng", rankable: eac3 });

    rememberSeriesTrack("s1", { subtitleLang: "eng" });

    expect(getSeriesTrackMemory("s1")?.subtitleTrack).toBeUndefined();
    expect(getSeriesTrackMemory("s1")?.audioTrack).toEqual(eac3);
  });

  test("goes when subtitles are turned off", () => {
    press("subtitle", { language: "eng", rankable: sdh });
    press("subtitle", { kind: "off", index: -1 });

    expect(getSeriesTrackMemory("s1")).toMatchObject({ subtitleLang: "off" });
    expect(getSeriesTrackMemory("s1")?.subtitleTrack).toBeUndefined();
  });
});

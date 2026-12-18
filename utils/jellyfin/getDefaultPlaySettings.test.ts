import type {
  BaseItemDto,
  MediaSourceInfo,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client";
import type { Settings } from "@/utils/atoms/settings";

// BitrateSelector is a React component module; only the BITRATES table matters.
jest.mock(
  "@/components/BitrateSelector",
  () => jest.requireActual("@/test-utils/stubModules").bitrateSelectorModule,
);

import { clearMmkv } from "@/test-utils/mmkv";
import {
  rememberSeriesTrack,
  rememberSeriesTrackFromRow,
} from "@/utils/seriesTrackMemory";
import { buildAudioMenu, buildSubtitleMenu } from "@/utils/subtitles/trackMenu";
import {
  getAdjacentStartTicks,
  getDefaultPlaySettings,
} from "./getDefaultPlaySettings";

const audio = (
  index: number,
  language: string,
  extra: Partial<MediaStream> = {},
): MediaStream => ({
  Type: "Audio",
  Index: index,
  Language: language,
  ...extra,
});

const sub = (
  index: number,
  language: string,
  extra: Partial<MediaStream> = {},
): MediaStream => ({
  Type: "Subtitle",
  Index: index,
  Language: language,
  ...extra,
});

const source = (
  streams: MediaStream[],
  defaults: { audio?: number; subtitle?: number } = {},
): MediaSourceInfo => ({
  Id: "src-1",
  MediaStreams: streams,
  DefaultAudioStreamIndex: defaults.audio,
  DefaultSubtitleStreamIndex: defaults.subtitle,
});

const episode = (mediaSource: MediaSourceInfo): BaseItemDto => ({
  Id: "ep-1",
  Type: "Episode",
  SeriesId: "series-1",
  MediaSources: [mediaSource],
});

const settingsWith = (patch: Partial<Settings>): Settings =>
  ({
    rememberAudioSelections: true,
    rememberSubtitleSelections: true,
    ...patch,
  }) as Settings;

const lang = (code: string) => ({ ThreeLetterISOLanguageName: code }) as never;

beforeEach(clearMmkv);

describe("language preferences apply on every path", () => {
  // Regression: this block used to be gated behind an `applyLanguagePreferences`
  // option that the item pages passed and every TV / native-player next-episode
  // handler forgot, so advancing an episode on Apple TV kept the server's
  // default track while the same show on the phone resolved correctly.
  test("subtitle preference is honoured with no options argument", () => {
    const item = episode(
      source([sub(0, "tur"), sub(1, "eng")], { subtitle: 0 }),
    );
    const result = getDefaultPlaySettings(
      item,
      settingsWith({ defaultSubtitleLanguage: lang("eng") }),
    );
    expect(result.subtitleIndex).toBe(1);
  });

  test("audio preference is honoured with no options argument", () => {
    const item = episode(
      source([audio(0, "tur"), audio(1, "eng")], { audio: 0 }),
    );
    const result = getDefaultPlaySettings(
      item,
      settingsWith({ defaultAudioLanguage: lang("eng") }),
    );
    expect(result.audioIndex).toBe(1);
  });

  test("no preference set leaves the server defaults untouched", () => {
    // Making the block unconditional must be a no-op for users who never
    // configured a language, or it would silently re-pick everyone's tracks.
    const item = episode(
      source([sub(0, "tur"), sub(1, "eng")], { subtitle: 0 }),
    );
    const result = getDefaultPlaySettings(item, settingsWith({}));
    expect(result.subtitleIndex).toBe(0);
  });
});

describe("findTrackByLanguage — ISO 639 variants", () => {
  test("matches a 639-2/B stream against a 639-2/T preference", () => {
    // CultureDto gives .NET-style /T ("deu"); streams are tagged /B ("ger").
    // Plain string equality never matched, so German preferences did nothing.
    const item = episode(source([sub(0, "tur"), sub(1, "ger")]));
    const result = getDefaultPlaySettings(
      item,
      settingsWith({ defaultSubtitleLanguage: lang("deu") }),
    );
    expect(result.subtitleIndex).toBe(1);
  });

  test("matches a 639-1 stream against a 639-2 preference", () => {
    const item = episode(source([sub(0, "tur"), sub(1, "sv")]));
    const result = getDefaultPlaySettings(
      item,
      settingsWith({ defaultSubtitleLanguage: lang("swe") }),
    );
    expect(result.subtitleIndex).toBe(1);
  });

  test("does not match Swahili for a Swedish preference", () => {
    // The old `substring(0, 2)` fallback turned "swe" into "sw" — Swahili.
    const item = episode(
      source([sub(0, "swa"), sub(1, "sw")], { subtitle: -1 }),
    );
    const result = getDefaultPlaySettings(
      item,
      settingsWith({ defaultSubtitleLanguage: lang("swe") }),
    );
    expect(result.subtitleIndex).toBe(-1);
  });

  test("prefers the default track when several share the language", () => {
    const item = episode(
      source([sub(0, "eng"), sub(1, "eng", { IsDefault: true })]),
    );
    const result = getDefaultPlaySettings(
      item,
      settingsWith({ defaultSubtitleLanguage: lang("eng") }),
    );
    expect(result.subtitleIndex).toBe(1);
  });
});

describe("findTrackByLanguage — region and script variants", () => {
  // Regression: tags were compared by primary subtag only, so "pt-BR" and
  // "pt-PT" (or "zh-Hans" and "zh-Hant") were one language and the first track
  // of it won, whichever variant had been picked.
  test("a remembered subtitle variant carries over to the same variant", () => {
    rememberSeriesTrack("series-1", { subtitleLang: "pt-BR" });
    const item = episode(source([sub(0, "pt-PT"), sub(1, "pt-BR")]));
    const result = getDefaultPlaySettings(item, settingsWith({}));
    expect(result.subtitleIndex).toBe(1);
  });

  test("a remembered script variant carries over to the same script", () => {
    rememberSeriesTrack("series-1", { subtitleLang: "zh-Hant" });
    const item = episode(source([sub(0, "zh-Hans"), sub(1, "zh-Hant")]));
    const result = getDefaultPlaySettings(item, settingsWith({}));
    expect(result.subtitleIndex).toBe(1);
  });

  test("a remembered audio variant carries over to the same variant", () => {
    rememberSeriesTrack("series-1", { audioLang: "es-419" });
    const item = episode(
      source([audio(0, "es-ES"), audio(1, "es-419")], { audio: 0 }),
    );
    const result = getDefaultPlaySettings(item, settingsWith({}));
    expect(result.audioIndex).toBe(1);
  });

  test("a remembered variant is not carried over to a different one", () => {
    rememberSeriesTrack("series-1", { subtitleLang: "pt-BR" });
    const item = episode(
      source([sub(0, "eng"), sub(1, "pt-PT")], { subtitle: 0 }),
    );
    const result = getDefaultPlaySettings(item, settingsWith({}));
    expect(result.subtitleIndex).toBe(0);
  });

  test("the track tagged exactly as remembered beats one that only shares the language", () => {
    // Both directions: a bare "por" track is not the Brazilian one that was
    // picked, and a Brazilian one is not the bare track that was picked.
    rememberSeriesTrack("series-1", { subtitleLang: "pt-BR" });
    expect(
      getDefaultPlaySettings(
        episode(source([sub(0, "por"), sub(1, "pt-BR")])),
        settingsWith({}),
      ).subtitleIndex,
    ).toBe(1);

    rememberSeriesTrack("series-1", { subtitleLang: "por" });
    expect(
      getDefaultPlaySettings(
        episode(source([sub(0, "pt-BR", { IsDefault: true }), sub(1, "por")])),
        settingsWith({}),
      ).subtitleIndex,
    ).toBe(1);
  });

  test("a remembered variant subtag carries over to the same one", () => {
    // Regression: variant subtags were dropped, so "ca-valencia" was plain
    // Catalan and "de-1901" was "de-1996".
    rememberSeriesTrack("series-1", { subtitleLang: "ca-valencia" });
    expect(
      getDefaultPlaySettings(
        episode(source([sub(0, "cat"), sub(1, "ca-valencia")])),
        settingsWith({}),
      ).subtitleIndex,
    ).toBe(1);

    rememberSeriesTrack("series-1", { subtitleLang: "de-1996" });
    expect(
      getDefaultPlaySettings(
        episode(source([sub(0, "de-1901"), sub(1, "de-1996")])),
        settingsWith({}),
      ).subtitleIndex,
    ).toBe(1);
  });

  test("a bare preference matches every variant and keeps the default-track rule", () => {
    // CultureDto codes carry no region, so the preference cannot choose between
    // variants: both match and the file's own default decides.
    const item = episode(
      source([sub(0, "pt-PT"), sub(1, "pt-BR", { IsDefault: true })]),
    );
    const result = getDefaultPlaySettings(
      item,
      settingsWith({ defaultSubtitleLanguage: lang("por") }),
    );
    expect(result.subtitleIndex).toBe(1);
  });
});

describe("subtitle mode", () => {
  const streams = [
    sub(0, "eng"),
    sub(1, "swe", { IsForced: true }),
    sub(2, "swe"),
    audio(3, "eng"),
  ];

  test("None disables subtitles even with a preference set", () => {
    const result = getDefaultPlaySettings(
      episode(source(streams, { subtitle: 0 })),
      settingsWith({
        subtitleMode: "None" as never,
        defaultSubtitleLanguage: lang("swe"),
      }),
    );
    expect(result.subtitleIndex).toBe(-1);
  });

  test("OnlyForced picks the forced track in the preferred language", () => {
    const result = getDefaultPlaySettings(
      episode(source(streams)),
      settingsWith({
        subtitleMode: "OnlyForced" as never,
        defaultSubtitleLanguage: lang("swe"),
      }),
    );
    expect(result.subtitleIndex).toBe(1);
  });

  test("Smart disables subtitles when audio already matches the preference", () => {
    const result = getDefaultPlaySettings(
      episode(source(streams, { audio: 3 })),
      settingsWith({
        subtitleMode: "Smart" as never,
        defaultSubtitleLanguage: lang("eng"),
        defaultAudioLanguage: lang("eng"),
      }),
    );
    expect(result.subtitleIndex).toBe(-1);
  });

  test("Smart enables subtitles when audio is a different language", () => {
    const jpAudio = [sub(0, "eng"), audio(1, "jpn")];
    const result = getDefaultPlaySettings(
      episode(source(jpAudio, { audio: 1 })),
      settingsWith({
        subtitleMode: "Smart" as never,
        defaultSubtitleLanguage: lang("eng"),
      }),
    );
    expect(result.subtitleIndex).toBe(0);
  });

  test("Smart disables subtitles when 639-1 audio (sv) matches 639-2/T subtitle preference (swe)", () => {
    const svAudioStreams = [sub(0, "swe"), audio(1, "sv")];
    const result = getDefaultPlaySettings(
      episode(source(svAudioStreams, { audio: 1 })),
      settingsWith({
        subtitleMode: "Smart" as never,
        defaultSubtitleLanguage: lang("swe"),
      }),
    );
    expect(result.subtitleIndex).toBe(-1);
  });

  test("Smart disables subtitles when 639-2/B audio (ger) matches 639-2/T subtitle preference (deu)", () => {
    const gerAudioStreams = [sub(0, "deu"), audio(1, "ger")];
    const result = getDefaultPlaySettings(
      episode(source(gerAudioStreams, { audio: 1 })),
      settingsWith({
        subtitleMode: "Smart" as never,
        defaultSubtitleLanguage: lang("deu"),
      }),
    );
    expect(result.subtitleIndex).toBe(-1);
  });

  test("Smart does not disable subtitles for Swahili (swa) audio when subtitle preference is Swedish (swe)", () => {
    const swaAudioStreams = [sub(0, "swe"), audio(1, "swa")];
    const result = getDefaultPlaySettings(
      episode(source(swaAudioStreams, { audio: 1 })),
      settingsWith({
        subtitleMode: "Smart" as never,
        defaultSubtitleLanguage: lang("swe"),
      }),
    );
    expect(result.subtitleIndex).toBe(0);
  });
});

describe("precedence", () => {
  test("previous-episode carry-over beats the language preference", () => {
    // The ranker match is the freshest signal — a deliberate pick on the last
    // episode must not be overwritten by a standing preference. The new episode
    // numbers its tracks differently, which is the whole reason the ranker
    // exists rather than a plain index carry-over.
    const prev = source([sub(0, "eng"), sub(1, "tur")]);
    const item = episode(source([sub(0, "fre"), sub(1, "eng"), sub(2, "tur")]));
    const result = getDefaultPlaySettings(
      item,
      settingsWith({ defaultSubtitleLanguage: lang("eng") }),
      { indexes: { subtitleIndex: 1 }, source: prev },
    );
    expect(result.subtitleIndex).toBe(2);
  });

  test("series memory beats the language preference", () => {
    rememberSeriesTrack("series-1", { subtitleLang: "tur" });
    const item = episode(source([sub(0, "eng"), sub(1, "tur")]));
    const result = getDefaultPlaySettings(
      item,
      settingsWith({ defaultSubtitleLanguage: lang("eng") }),
    );
    expect(result.subtitleIndex).toBe(1);
  });

  test("a remembered 'off' survives the language preference", () => {
    rememberSeriesTrack("series-1", { subtitleLang: "off" });
    const item = episode(source([sub(0, "eng")], { subtitle: 0 }));
    const result = getDefaultPlaySettings(
      item,
      settingsWith({ defaultSubtitleLanguage: lang("eng") }),
    );
    expect(result.subtitleIndex).toBe(-1);
  });

  test("series memory is ignored when the toggle is off", () => {
    rememberSeriesTrack("series-1", { subtitleLang: "tur" });
    const item = episode(source([sub(0, "eng"), sub(1, "tur")]));
    const result = getDefaultPlaySettings(
      item,
      settingsWith({
        rememberSubtitleSelections: false,
        defaultSubtitleLanguage: lang("eng"),
      }),
    );
    expect(result.subtitleIndex).toBe(0);
  });
});

describe("a picked track keeps its variant on the next episode", () => {
  // The reported case: German defaults, English audio and English SDH picked in
  // one episode. Episode 2 muxes its tracks in another order, with a forced
  // English and an English commentary listed ahead of the tracks that were picked.
  const german = settingsWith({
    defaultAudioLanguage: lang("deu"),
    defaultSubtitleLanguage: lang("deu"),
  });
  const srt = { Codec: "subrip" };
  const sdh = { ...srt, IsHearingImpaired: true };
  const ep1 = [
    audio(1, "ger", { Codec: "ac3", IsDefault: true }),
    audio(2, "eng", { Codec: "eac3" }),
    sub(3, "ger", srt),
    sub(4, "eng", srt),
    sub(5, "eng", sdh),
  ];
  const commentary = audio(1, "eng", { Codec: "ac3" });
  const germanAudio = audio(2, "ger", { Codec: "ac3", IsDefault: true });
  const englishAudio = audio(3, "eng", { Codec: "eac3" });
  const forcedEnglish = sub(4, "eng", { ...srt, IsForced: true });
  const germanSubtitle = sub(5, "ger", srt);
  const plainEnglish = sub(6, "eng", srt);
  const sdhEnglish = sub(7, "eng", sdh);
  const ep2 = [
    commentary,
    germanAudio,
    englishAudio,
    forcedEnglish,
    germanSubtitle,
    plainEnglish,
    sdhEnglish,
  ];
  // The English tracks of episode 1 do not exist here.
  const ep3 = [
    audio(1, "ger", { Codec: "ac3", IsDefault: true }),
    sub(2, "ger", srt),
  ];

  const next = (streams: MediaStream[]) =>
    episode(source(streams, { audio: 2, subtitle: 5 }));

  // Through the rows a menu builds, as every surface that records a pick does.
  const press = (
    kind: "audio" | "subtitle",
    streams: MediaStream[],
    index: number,
  ) => {
    const rows =
      kind === "audio"
        ? buildAudioMenu(streams, { isTranscoding: false, originalLabel: "" })
        : buildSubtitleMenu(streams, {
            selectedIndex: -1,
            offLabel: "Off",
            isTranscoding: false,
          });
    const row = rows.find((r) => r.index === index);
    if (!row) throw new Error(`no ${kind} row at ${index}`);
    rememberSeriesTrackFromRow({
      item: episode(source(streams)),
      kind,
      row,
      settings: german,
    });
  };

  test("a fresh start brings back English audio and English SDH", () => {
    press("audio", ep1, 2);
    press("subtitle", ep1, 5);

    const result = getDefaultPlaySettings(next(ep2), german);

    expect(result).toMatchObject({ audioIndex: 3, subtitleIndex: 7 });
  });

  test("the next episode of a playing session keeps English audio and English SDH", () => {
    const result = getDefaultPlaySettings(next(ep2), german, {
      indexes: { audioIndex: 2, subtitleIndex: 5 },
      source: source(ep1),
    });

    expect(result).toMatchObject({ audioIndex: 3, subtitleIndex: 7 });
  });

  test.each([
    ["forced, plain, SDH", [forcedEnglish, plainEnglish, sdhEnglish]],
    ["forced, SDH, plain", [forcedEnglish, sdhEnglish, plainEnglish]],
    ["plain, forced, SDH", [plainEnglish, forcedEnglish, sdhEnglish]],
    ["plain, SDH, forced", [plainEnglish, sdhEnglish, forcedEnglish]],
    ["SDH, forced, plain", [sdhEnglish, forcedEnglish, plainEnglish]],
    ["SDH, plain, forced", [sdhEnglish, plainEnglish, forcedEnglish]],
  ])(
    "finds the SDH track when the episode lists its English subtitles as %s",
    (_, english) => {
      press("audio", ep1, 2);
      press("subtitle", ep1, 5);
      const streams = [
        commentary,
        germanAudio,
        englishAudio,
        germanSubtitle,
      ].concat(english);

      const fresh = getDefaultPlaySettings(next(streams), german);
      const carried = getDefaultPlaySettings(next(streams), german, {
        indexes: { audioIndex: 2, subtitleIndex: 5 },
        source: source(ep1),
      });

      expect([fresh.subtitleIndex, carried.subtitleIndex]).toEqual([7, 7]);
    },
  );

  test("keeps an SDH pick that the server marks in the title only", () => {
    // A server before 10.9 sends no IsHearingImpaired flag, and the muxer's
    // title, which the display title carries, is all that tells the tracks apart.
    const titled = (index: number, title: string) =>
      sub(index, "eng", { ...srt, DisplayTitle: title });
    const before = [
      sub(3, "ger", srt),
      titled(4, "English"),
      titled(5, "English (SDH)"),
    ];
    const after = [
      sub(4, "ger", srt),
      sub(5, "ger", srt),
      titled(6, "English"),
      titled(7, "English (SDH)"),
    ];
    press("subtitle", before, 5);

    const fresh = getDefaultPlaySettings(next(after), german);
    const carried = getDefaultPlaySettings(next(after), german, {
      indexes: { subtitleIndex: 5 },
      source: source(before),
    });

    expect([fresh.subtitleIndex, carried.subtitleIndex]).toEqual([7, 7]);
  });

  // Found in review: the display title also carries the tags the server
  // appends to the muxer's title, Default among them, so it changed when the
  // next episode marked the plain track default and the SDH pick was lost.
  test("keeps an SDH pick marked in the title only when another track is the default", () => {
    const titled = (index: number, title: string, isDefault = false) =>
      sub(index, "eng", {
        ...srt,
        Title: title,
        DisplayTitle: `${title}${isDefault ? " - Default" : ""} - SUBRIP`,
        IsDefault: isDefault,
      });
    const before = [
      sub(3, "ger", srt),
      titled(4, "English"),
      titled(5, "English SDH", true),
    ];
    const after = [
      sub(4, "ger", srt),
      titled(5, "English SDH"),
      titled(6, "English", true),
    ];
    press("subtitle", before, 5);
    const nextEpisode = episode(source(after, { subtitle: 6 }));

    const fresh = getDefaultPlaySettings(nextEpisode, german);
    const carried = getDefaultPlaySettings(nextEpisode, german, {
      indexes: { subtitleIndex: 5 },
      source: source(before),
    });

    expect([fresh.subtitleIndex, carried.subtitleIndex]).toEqual([5, 5]);
  });

  test("a tie between tracks of one language goes to the one the file marks as default", () => {
    // Nothing tells these two audio tracks apart but the flag, as the language
    // lookup this refines saw them.
    const tied = [
      audio(1, "eng", { Codec: "eac3" }),
      audio(2, "eng", { Codec: "eac3", IsDefault: true }),
    ];
    press("audio", [audio(1, "eng", { Codec: "eac3" })], 1);

    expect(getDefaultPlaySettings(next(tied), german).audioIndex).toBe(2);
  });

  test("a remembered track has no position, so none of the next episode's scores", () => {
    // Were it counted as the first audio track, the first track of the next
    // episode would get the point for the position and outscore the right
    // codec.
    press("audio", [audio(1, "eng", { Codec: "eac3" })], 1);
    const streams = [
      audio(1, "eng", { Codec: "ac3" }),
      audio(2, "eng", { Codec: "eac3" }),
    ];

    expect(getDefaultPlaySettings(next(streams), german).audioIndex).toBe(2);
  });

  test("a plain English pick is not turned into the SDH track listed before it", () => {
    const sdhFirst = [
      commentary,
      germanAudio,
      englishAudio,
      sdhEnglish,
      forcedEnglish,
      germanSubtitle,
      plainEnglish,
    ];
    press("subtitle", ep1, 4);

    const fresh = getDefaultPlaySettings(next(sdhFirst), german);
    const carried = getDefaultPlaySettings(next(sdhFirst), german, {
      indexes: { subtitleIndex: 4 },
      source: source(ep1),
    });

    expect(fresh.subtitleIndex).toBe(6);
    expect(carried.subtitleIndex).toBe(6);
  });

  test("a forced pick stays forced and a full pick stays full", () => {
    press("subtitle", ep2, 4);
    expect(getDefaultPlaySettings(next(ep2), german).subtitleIndex).toBe(4);

    press("subtitle", ep2, 6);
    expect(getDefaultPlaySettings(next(ep2), german).subtitleIndex).toBe(6);
  });

  test("subtitles off are remembered next to the audio", () => {
    press("audio", ep1, 2);
    press("subtitle", ep1, -1);

    expect(getDefaultPlaySettings(next(ep2), german)).toMatchObject({
      audioIndex: 3,
      subtitleIndex: -1,
    });
  });

  test("falls back to the German defaults when the picked language is absent", () => {
    press("audio", ep1, 2);
    press("subtitle", ep1, 5);

    expect(getDefaultPlaySettings(next(ep3), german)).toMatchObject({
      audioIndex: 1,
      subtitleIndex: 2,
    });
  });

  // Found in review: the episode after one that fell back carried the fallback
  // on, while a fresh start of it brought back the picks the series holds, so
  // autoplay and the series page started the same episode differently.
  test.each([
    [
      "has neither English track",
      [audio(1, "ger", { Codec: "ac3" }), sub(2, "ger", srt)],
      { audioIndex: 1, subtitleIndex: 2 },
    ],
    [
      "has English but no SDH",
      [
        audio(1, "ger", { Codec: "ac3" }),
        audio(2, "eng", { Codec: "eac3" }),
        sub(3, "ger", srt),
        sub(4, "eng", srt),
      ],
      { audioIndex: 2, subtitleIndex: 4 },
    ],
    [
      "has no subtitle in English or German",
      [audio(1, "ger", { Codec: "ac3" }), sub(2, "fre", srt)],
      { audioIndex: 1, subtitleIndex: -1 },
    ],
  ])(
    "the episode after one that %s goes back to English and English SDH",
    (_, fallbackStreams, fallback) => {
      press("audio", ep1, 2);
      press("subtitle", ep1, 5);
      const play = (streams: MediaStream[]) =>
        episode(source(streams, { audio: 1 }));

      const third = getDefaultPlaySettings(play(fallbackStreams), german, {
        indexes: { audioIndex: 2, subtitleIndex: 5 },
        source: source(ep1),
      });
      const fourth = {
        fresh: getDefaultPlaySettings(play(ep1), german),
        autoplay: getDefaultPlaySettings(play(ep1), german, {
          indexes: {
            audioIndex: third.audioIndex,
            subtitleIndex: third.subtitleIndex,
          },
          source: third.mediaSource ?? undefined,
        }),
      };

      expect(third).toMatchObject(fallback);
      expect(fourth).toMatchObject({
        fresh: { audioIndex: 2, subtitleIndex: 5 },
        autoplay: { audioIndex: 2, subtitleIndex: 5 },
      });
    },
  );

  // The series memory goes first only over a track that is not the one it
  // holds. These are the tracks a carry must still take over it.
  test("a subtitle without a language, which the memory cannot hold, is still carried", () => {
    press("subtitle", ep1, 5);
    const streams = [
      sub(3, "ger", srt),
      sub(4, "eng", sdh),
      { Type: "Subtitle", Index: 5, Codec: "ass" } as MediaStream,
    ];

    const result = getDefaultPlaySettings(episode(source(streams)), german, {
      indexes: { subtitleIndex: 5 },
      source: source(streams),
    });

    expect(result.subtitleIndex).toBe(5);
  });

  test("a remembered 'off' leaves a subtitle the player switched on to the carry", () => {
    // Subtitles off are remembered, so a subtitle showing at the end of an
    // episode of the series can be one the mute automation switched on, which
    // counts on the carry to find it on the next episode.
    press("subtitle", ep1, -1);

    const result = getDefaultPlaySettings(next(ep2), german, {
      indexes: { subtitleIndex: 5 },
      source: source(ep1),
    });

    expect(result.subtitleIndex).toBe(7);
  });

  test("the carry keeps the position of a pick the memory cannot tell from its twin", () => {
    // A fresh start takes the first English track: nothing it remembers tells
    // the two apart. The carry still has the position.
    const twins = [sub(3, "ger", srt), sub(4, "eng", srt), sub(5, "eng", srt)];
    const after = [sub(6, "ger", srt), sub(7, "eng", srt), sub(8, "eng", srt)];
    press("subtitle", twins, 5);

    const result = getDefaultPlaySettings(episode(source(after)), german, {
      indexes: { subtitleIndex: 5 },
      source: source(twins),
    });

    expect(result.subtitleIndex).toBe(8);
  });

  // The ranker reads a track without a language as having none, and then
  // matches on codec, flags and title alone, whatever language the track has.
  test("a remembered track with no language is not matched to another language", () => {
    press("subtitle", [sub(1, "ger", srt), sub(2, "und", srt)], 2);
    const after = [sub(1, "fre", srt), sub(2, "ger", srt)];

    expect(getDefaultPlaySettings(next(after), german).subtitleIndex).toBe(2);
  });

  test("a remembered track is not matched to another language on its title", () => {
    press(
      "subtitle",
      [sub(1, "eng", { ...sdh, DisplayTitle: "Subtitles" })],
      1,
    );
    const after = [
      sub(1, "fre", { ...srt, DisplayTitle: "Subtitles" }),
      sub(2, "ger", srt),
    ];

    expect(getDefaultPlaySettings(next(after), german).subtitleIndex).toBe(2);
  });

  test("a record without a variant still resolves by language", () => {
    // What builds before this change wrote: the language and nothing else.
    rememberSeriesTrack("series-1", { audioLang: "eng", subtitleLang: "eng" });

    expect(getDefaultPlaySettings(next(ep2), german)).toMatchObject({
      audioIndex: 1,
      subtitleIndex: 4,
    });
  });

  test("a variant of another language than the stored one is ignored", () => {
    // A build without variants rewrote the language and left the old variant.
    rememberSeriesTrack("series-1", {
      subtitleLang: "ger",
      subtitleTrack: { Language: "eng", IsHearingImpaired: true },
    });

    expect(getDefaultPlaySettings(next(ep2), german).subtitleIndex).toBe(5);
  });
});

describe("picks made on another version of the item", () => {
  const version = (id: string, streams: MediaStream[]) => ({
    ...source(streams),
    Id: id,
  });
  const a = version("a", [
    audio(1, "eng"),
    audio(2, "fre"),
    sub(3, "eng"),
    sub(4, "fre"),
  ]);
  const b = version("b", [
    audio(1, "eng"),
    audio(2, "ger"),
    audio(3, "fre"),
    sub(4, "eng"),
    sub(5, "fre"),
  ]);
  const onVersion = (target: MediaSourceInfo) => ({
    ...episode(target),
    MediaSources: [target],
  });

  // The remember settings carry a track to the next item, not to another
  // version of the same one.
  test("carries a pick whatever the remember settings say", () => {
    const result = getDefaultPlaySettings(
      onVersion(b),
      settingsWith({ rememberSubtitleSelections: false }),
      { indexes: { subtitleIndex: 4 }, pickedOn: { subtitle: a } },
    );
    expect(result.subtitleIndex).toBe(5);
  });

  test("leaves the series memory to the remember settings", () => {
    rememberSeriesTrack("series-1", { subtitleLang: "fre" });
    const result = getDefaultPlaySettings(
      onVersion({ ...b, DefaultSubtitleStreamIndex: 4 }),
      settingsWith({ rememberSubtitleSelections: false }),
      { indexes: { audioIndex: 2 }, pickedOn: { audio: a } },
    );
    expect(result.subtitleIndex).toBe(4);
  });

  test("a pick for this same item goes ahead of the series memory", () => {
    rememberSeriesTrack("series-1", { subtitleLang: "eng" });
    const result = getDefaultPlaySettings(onVersion(b), settingsWith({}), {
      indexes: { subtitleIndex: 4 },
      pickedOn: { subtitle: a },
    });
    expect(result.subtitleIndex).toBe(5);
  });

  test("matches each pick from the version it was made on", () => {
    const c = version("c", [audio(1, "fre"), sub(2, "fre"), sub(3, "eng")]);
    const result = getDefaultPlaySettings(onVersion(c), settingsWith({}), {
      indexes: { audioIndex: 2, subtitleIndex: 4 },
      pickedOn: { audio: a, subtitle: b },
    });
    expect(result).toEqual(
      expect.objectContaining({ audioIndex: 1, subtitleIndex: 3 }),
    );
  });

  // Smart turns subtitles on for audio in another language than the one the
  // subtitles are wanted in: it must read the audio the pick resolved to.
  test("applies the subtitle mode to the audio the pick resolved to", () => {
    const result = getDefaultPlaySettings(
      onVersion({ ...b, DefaultAudioStreamIndex: 1 }),
      settingsWith({
        subtitleMode: "Smart" as never,
        defaultSubtitleLanguage: lang("eng"),
      }),
      { indexes: { audioIndex: 2 }, pickedOn: { audio: a } },
    );
    expect(result).toEqual(
      expect.objectContaining({ audioIndex: 3, subtitleIndex: 4 }),
    );
  });
});

describe("version carry-over on sequential play", () => {
  // Jellyfin 12 groups alternate episode versions in MediaSources like movie
  // versions. Advancing an episode keeps the version the user was watching,
  // matched by name the way jellyfin-web's getMatchingMediaSource does.
  const named = (id: string, name: string, streams: MediaStream[] = []) => ({
    ...source(streams),
    Id: id,
    Name: name,
  });
  const twoVersions = (): BaseItemDto => ({
    ...episode(named("next-1080", "1080p")),
    MediaSources: [
      named("next-1080", "1080p", [sub(0, "eng")]),
      named("next-4k", "4K", [sub(0, "fre"), sub(1, "eng")]),
    ],
  });

  test("picks the next episode's version with the same name", () => {
    const result = getDefaultPlaySettings(twoVersions(), settingsWith({}), {
      indexes: { subtitleIndex: 0 },
      source: named("cur-4k", "4K", [sub(0, "eng")]),
    });
    expect(result.mediaSource?.Id).toBe("next-4k");
    // Track carry-over ranks against the matched version's streams.
    expect(result.subtitleIndex).toBe(1);
  });

  test("falls back to the first version when no name matches", () => {
    const result = getDefaultPlaySettings(twoVersions(), settingsWith({}), {
      source: named("cur-720", "720p"),
    });
    expect(result.mediaSource?.Id).toBe("next-1080");
  });

  test("offline keeps the first version", () => {
    // A download's item lists every server version, not only the one on disk.
    const result = getDefaultPlaySettings(twoVersions(), settingsWith({}), {
      source: named("cur-4k", "4K"),
      offline: true,
    });
    expect(result.mediaSource?.Id).toBe("next-1080");
  });

  test("uses the first version without a previous source", () => {
    const result = getDefaultPlaySettings(twoVersions(), settingsWith({}));
    expect(result.mediaSource?.Id).toBe("next-1080");
  });
});

describe("getAdjacentStartTicks", () => {
  const resumed = (sources: MediaSourceInfo[]): BaseItemDto => ({
    Id: "ep-2",
    MediaSources: sources,
    UserData: { Key: "", PlaybackPositionTicks: 600 },
  });

  test("the primary version resumes at the item's position", () => {
    const item = resumed([{ Id: "ep-2" }, { Id: "ep-2-4k" }]);
    expect(getAdjacentStartTicks(item, { Id: "ep-2" }, false, "12.0.0")).toBe(
      600,
    );
  });

  test("an alternate version does not take the primary's position", () => {
    // Jellyfin 12 keeps UserData per version: the item's is the primary's.
    const item = resumed([{ Id: "ep-2" }, { Id: "ep-2-4k" }]);
    expect(
      getAdjacentStartTicks(item, { Id: "ep-2-4k" }, false, "12.0.0"),
    ).toBe(0);
  });

  // Before Jellyfin 12 the versions share the primary's UserData: starting
  // one from the top would throw the resume point away.
  test.each([
    ["on Jellyfin 10.11", "10.11.2"],
    ["while the server version is not known", undefined],
  ])(
    "an alternate version resumes at the item's position %s",
    (_case, version) => {
      const item = resumed([{ Id: "ep-2" }, { Id: "ep-2-4k" }]);
      expect(
        getAdjacentStartTicks(item, { Id: "ep-2-4k" }, false, version),
      ).toBe(600);
    },
  );

  test("plugin streams are not versions and keep the item's position", () => {
    // None of the sources is the item itself, so none has its own UserData.
    const item = resumed([{ Id: "stream-a" }, { Id: "stream-b" }]);
    expect(
      getAdjacentStartTicks(item, { Id: "stream-a" }, false, "12.0.0"),
    ).toBe(600);
  });

  test("a download keeps its own position", () => {
    // The record's item lists every server version, so the source matched
    // here need not be the one on disk; its position is kept as before.
    const item = resumed([{ Id: "ep-2" }, { Id: "ep-2-4k" }]);
    expect(getAdjacentStartTicks(item, { Id: "ep-2-4k" }, true, "12.0.0")).toBe(
      600,
    );
  });
});

describe("the quality", () => {
  const movie: BaseItemDto = { Id: "movie", Type: "Movie" };

  // The player measures what Auto stands for; here it is only handed on.
  test("is Auto, the default, before the settings are loaded", () => {
    expect(getDefaultPlaySettings(movie, null).bitrate).toEqual({
      key: "Auto",
      value: undefined,
    });
  });

  test("is the one the settings hold", () => {
    const eight = { key: "8 Mb/s", value: 8_000_000 };

    expect(
      getDefaultPlaySettings(movie, { defaultBitrate: eight } as Settings)
        .bitrate,
    ).toBe(eight);
  });
});

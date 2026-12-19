import type {
  MediaSourceInfo,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client/models";
import {
  AudioStreamRanker,
  StreamRanker,
  SubtitleStreamRanker,
} from "./streamRanker";

const video: MediaStream = { Type: "Video", Index: 0 };
const subtitle = (
  Index: number,
  Language: string,
  extra: Partial<MediaStream> = {},
): MediaStream => ({
  Type: "Subtitle",
  Index,
  Language,
  Codec: "subrip",
  DisplayTitle: `${Language} - SUBRIP`,
  ...extra,
});
const audio = (
  Index: number,
  Language: string,
  Codec: string,
  DisplayTitle: string,
): MediaStream => ({ Type: "Audio", Index, Language, Codec, DisplayTitle });

const rank = (
  ranker: StreamRanker,
  prevIndex: number,
  prevSource: MediaSourceInfo,
  streams: MediaStream[],
) => {
  const result: { index?: number; matched: boolean } = { matched: false };
  const options: Record<string, unknown> = { matched: false };
  ranker.rankStream(prevIndex, prevSource, streams, options);
  result.matched = options.matched === true;
  result.index = (options.DefaultSubtitleStreamIndex ??
    options.DefaultAudioStreamIndex) as number | undefined;
  return result;
};

describe("StreamRanker", () => {
  // A library that keeps text subtitles only drops the image track and leaves
  // its Index unused, so a stream's Index is not its place in the list.
  const gapped: MediaSourceInfo = {
    MediaStreams: [
      video,
      audio(1, "eng", "aac", "English - AAC"),
      subtitle(3, "eng"),
      subtitle(4, "fre"),
    ],
  };
  const next = [
    video,
    audio(1, "eng", "aac", "English - AAC"),
    subtitle(2, "eng"),
    subtitle(3, "fre"),
  ];

  test("finds the previous track by its Index, not by its place in the list", () => {
    const ranker = new StreamRanker(new SubtitleStreamRanker());

    expect(rank(ranker, 3, gapped, next)).toEqual({ index: 2, matched: true });
    expect(rank(ranker, 4, gapped, next)).toEqual({ index: 3, matched: true });
  });
});

describe("AudioStreamRanker", () => {
  const encode: MediaSourceInfo = {
    MediaStreams: [
      video,
      audio(1, "eng", "aac", "English - AAC - Stereo"),
      audio(2, "fre", "aac", "French - AAC - Stereo"),
    ],
  };

  // A remux of the same film: other codec, other title, French first. The
  // language alone scored 2, under the threshold of 3, so the pick was lost.
  test("keeps the language on a track encoded differently", () => {
    const remux = [
      video,
      audio(1, "fre", "truehd", "French - TRUEHD - 7.1"),
      audio(2, "eng", "truehd", "English - TRUEHD - 7.1"),
    ];

    expect(
      rank(new StreamRanker(new AudioStreamRanker()), 2, encode, remux),
    ).toEqual({ index: 1, matched: true });
  });

  test("does not take another language for the one picked", () => {
    const englishAndGerman = [
      video,
      audio(1, "eng", "aac", "English - AAC - Stereo"),
      audio(2, "ger", "aac", "German - AAC - Stereo"),
    ];

    expect(
      rank(
        new StreamRanker(new AudioStreamRanker()),
        2,
        encode,
        englishAndGerman,
      ).matched,
    ).toBe(false);
  });
});

describe("SubtitleStreamRanker, one language in several variants", () => {
  const ranker = new StreamRanker(new SubtitleStreamRanker());
  const sdh = { IsHearingImpaired: true };
  const forced = { IsForced: true };

  test("keeps a hearing impaired pick when a plain track sits at its old position", () => {
    const prev: MediaSourceInfo = {
      MediaStreams: [
        video,
        subtitle(1, "ger"),
        subtitle(2, "eng"),
        subtitle(3, "eng", sdh),
      ],
    };
    // The plain track is now where the SDH one was; the SDH one comes later.
    const next = [
      video,
      subtitle(1, "eng", forced),
      subtitle(2, "ger"),
      subtitle(3, "eng"),
      subtitle(4, "eng", sdh),
    ];

    expect(rank(ranker, 3, prev, next)).toEqual({ index: 4, matched: true });
  });

  // The flag is worth more than the codec and the position together. Listing
  // the plain track first makes a tie go to it, so this fails at any lower
  // weight.
  test("weighs the hearing impaired flag above the codec and the position", () => {
    const prev: MediaSourceInfo = {
      MediaStreams: [video, subtitle(1, "eng", sdh)],
    };
    const next = [
      video,
      subtitle(1, "eng"),
      subtitle(2, "eng", { ...sdh, Codec: "ass" }),
    ];

    expect(rank(ranker, 1, prev, next)).toEqual({ index: 2, matched: true });
  });

  test("keeps a plain pick when a hearing impaired track is listed first", () => {
    const prev: MediaSourceInfo = {
      MediaStreams: [
        video,
        subtitle(1, "ger"),
        subtitle(2, "eng"),
        subtitle(3, "eng", sdh),
      ],
    };
    const next = [
      video,
      subtitle(1, "ger"),
      subtitle(2, "eng", sdh),
      subtitle(3, "eng"),
    ];

    expect(rank(ranker, 2, prev, next)).toEqual({ index: 3, matched: true });
  });

  // The forced track matches the hearing impaired flag, the codec and the
  // position, the full one none of them: forced still counts for more than
  // those three, so the full one wins, and a lower weight turns this around.
  test("prefers a full track to a forced one for a full pick", () => {
    const prev: MediaSourceInfo = { MediaStreams: [video, subtitle(1, "eng")] };
    const next = [
      video,
      subtitle(1, "eng", forced),
      subtitle(2, "eng", { ...sdh, Codec: "ass" }),
    ];

    expect(rank(ranker, 1, prev, next)).toEqual({ index: 2, matched: true });
  });

  // Found in review. Jellyfin's display title is the muxer's title with the
  // tags the server appends, Default among them, so the same track reads
  // differently in an episode that marks another one default: the SDH pick
  // lost its title points and the plain track at its old position won.
  test("knows an SDH track without the flag by its title, whichever track is default", () => {
    const titled = (
      Index: number,
      Title: string,
      extra: Partial<MediaStream> = {},
    ) =>
      subtitle(Index, "eng", {
        Title,
        DisplayTitle: `${Title}${extra.IsDefault ? " - Default" : ""} - SUBRIP`,
        ...extra,
      });
    const prev: MediaSourceInfo = {
      MediaStreams: [
        video,
        subtitle(1, "ger"),
        titled(2, "English"),
        titled(3, "English SDH", { IsDefault: true }),
      ],
    };
    const next = [
      video,
      subtitle(1, "ger"),
      titled(2, "English SDH"),
      titled(3, "English", { IsDefault: true }),
    ];

    expect(rank(ranker, 3, prev, next)).toEqual({ index: 2, matched: true });
  });
});

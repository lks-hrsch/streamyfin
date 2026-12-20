import type {
  BaseItemDto,
  MediaSourceInfo,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client/models";

/**
 * A movie in two versions for the specs that switch between them. The same
 * language sits at another index in each, so an index carried over unchanged
 * is another track.
 */
const video = (title: string): MediaStream => ({
  Type: "Video",
  Index: 0,
  DisplayTitle: title,
});

const track = (
  type: "Audio" | "Subtitle",
  index: number,
  language: string,
  title: string,
): MediaStream => ({
  Type: type,
  Index: index,
  Language: language,
  Codec: type === "Audio" ? "aac" : "srt",
  DisplayTitle: title,
});

/** English and Japanese audio, no subtitles. */
export const THEATRICAL: MediaSourceInfo = {
  Id: "movie-1",
  Name: "Theatrical",
  DefaultAudioStreamIndex: 1,
  MediaStreams: [
    video("1080p"),
    track("Audio", 1, "eng", "English AAC"),
    track("Audio", 2, "jpn", "Japanese AAC"),
  ],
};

/** The audio the other way round, and subtitles with German listed last. */
export const DIRECTORS_CUT: MediaSourceInfo = {
  Id: "movie-1-cut",
  Name: "Director's Cut",
  DefaultAudioStreamIndex: 2,
  DefaultSubtitleStreamIndex: 3,
  MediaStreams: [
    video("4K"),
    track("Audio", 1, "jpn", "Japanese AAC"),
    track("Audio", 2, "eng", "English AAC"),
    track("Subtitle", 3, "eng", "English SRT"),
    track("Subtitle", 4, "ger", "German SRT"),
  ],
};

export const TWO_VERSION_MOVIE: BaseItemDto = {
  Id: "movie-1",
  Name: "The Movie",
  Type: "Movie",
  MediaSources: [THEATRICAL, DIRECTORS_CUT],
};

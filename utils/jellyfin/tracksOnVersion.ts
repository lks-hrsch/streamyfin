import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import type { SelectedOptions } from "@/hooks/useDefaultPlaySettings";
import type { Settings } from "@/utils/atoms/settings";
import { SUBTITLES_OFF } from "@/utils/subtitles/subtitleIndex";
import { getDefaultPlaySettings } from "./getDefaultPlaySettings";

/** A track the user picked, with the version it was picked on. */
export interface TrackPick {
  source: MediaSourceInfo;
  index: number;
}

export interface TrackPicks {
  audio?: TrackPick;
  subtitle?: TrackPick;
}

/**
 * The tracks to use on `version`. Stream indexes are per version, so each pick
 * is matched again from the version it was made on: a version that lacks the
 * track falls back to its own default and the pick stays as it was.
 */
export const tracksOnVersion = (
  item: BaseItemDto,
  version: MediaSourceInfo,
  settings: Settings | null,
  { audio, subtitle }: TrackPicks,
): { audioIndex?: number; subtitleIndex: number } => {
  const { audioIndex, subtitleIndex } = getDefaultPlaySettings(
    { ...item, MediaSources: [version] },
    settings,
    {
      indexes: { audioIndex: audio?.index, subtitleIndex: subtitle?.index },
      pickedOn: { audio: audio?.source, subtitle: subtitle?.source },
    },
  );
  return { audioIndex, subtitleIndex: subtitleIndex ?? SUBTITLES_OFF };
};

/** The item page's selection after the user picked an audio track. */
export const pickAudio = (
  options: SelectedOptions,
  index: number,
): SelectedOptions => ({
  ...options,
  audioIndex: index,
  picks: {
    ...options.picks,
    audio: options.mediaSource && { source: options.mediaSource, index },
  },
});

/**
 * The item page's selection after the user picked a subtitle: a track of the
 * version, "off", or with `subtitlePath` a file saved on this device. A file
 * is not a track of any version, so it leaves no pick to match.
 */
export const pickSubtitle = (
  options: SelectedOptions,
  index: number,
  subtitlePath?: string,
): SelectedOptions => ({
  ...options,
  subtitleIndex: index,
  subtitlePath,
  picks: {
    ...options.picks,
    subtitle:
      !subtitlePath && options.mediaSource
        ? { source: options.mediaSource, index }
        : undefined,
  },
});

/** The item page's selection on another version of the item. */
export const selectVersion = (
  options: SelectedOptions,
  item: BaseItemDto,
  version: MediaSourceInfo,
  settings: Settings | null,
): SelectedOptions => {
  // By object, not by Id: a refetched version can hold new tracks.
  if (version === options.mediaSource) return options;
  return {
    ...options,
    mediaSource: version,
    ...tracksOnVersion(item, version, settings, options.picks ?? {}),
    // A saved file belongs to the item and every version lists it at the same
    // index, so it stays picked.
    ...(options.subtitlePath && { subtitleIndex: options.subtitleIndex }),
  };
};

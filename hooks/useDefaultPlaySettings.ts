import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client";
import { useMemo } from "react";
import type { Bitrate } from "@/constants/Playback";
import { useDownload } from "@/providers/DownloadProvider";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import type { Settings } from "@/utils/atoms/settings";
import { recordedTracks } from "@/utils/downloads/recordedTracks";
import { getDefaultPlaySettings } from "@/utils/jellyfin/getDefaultPlaySettings";
import type { TrackPicks } from "@/utils/jellyfin/tracksOnVersion";
import { SUBTITLES_OFF } from "@/utils/subtitles/subtitleIndex";

/**
 * React hook wrapper for getDefaultPlaySettings.
 * Used in UI components for initial playback (no previous track state).
 *
 * @param item - The media item to play
 * @param settings - User settings (language preferences, bitrate, etc.)
 */
const useDefaultPlaySettings = (
  item: BaseItemDto | null | undefined,
  settings: Settings | null,
) =>
  useMemo(() => {
    const { mediaSource, audioIndex, subtitleIndex, bitrate } =
      getDefaultPlaySettings(item, settings);

    return {
      defaultMediaSource: mediaSource,
      defaultAudioIndex: audioIndex,
      defaultSubtitleIndex: subtitleIndex,
      defaultBitrate: bitrate,
    };
  }, [item, settings]);

/** The version, tracks and quality Play starts an item with. */
export type SelectedOptions = {
  bitrate: Bitrate;
  mediaSource: MediaSourceInfo | undefined;
  audioIndex: number | undefined;
  subtitleIndex: number;
  /** The file of a subtitle saved on this device, when one is picked. */
  subtitlePath?: string;
  /**
   * The tracks the user picked on the page, for a version switch. They live
   * here so they go when the page's defaults replace the selection.
   */
  picks?: TrackPicks;
};

/**
 * What Play starts an item with before anything is picked: the version,
 * tracks and quality of getDefaultPlaySettings, as the item pages and the
 * series page's Play use them. Covered by useDefaultPlaySettings.test.tsx.
 *
 * The same object comes back until one of its values changes: the item
 * pages seed their pickers from it in an effect, and a new one on every
 * render would put the user's picks back to the defaults.
 */
export const useDefaultPlayOptions = (
  item: BaseItemDto | null | undefined,
  settings: Settings | null,
): SelectedOptions => {
  const isOffline = useOfflineMode();
  const { getDownloadedItemById } = useDownload();
  // A download pins the tracks it was pulled with, and only the record knows
  // them: resolving against the server media source hands back an index for a
  // stream the local file may not contain. An old record's placeholders name
  // none (recordedTracks).
  const downloadedTracks =
    isOffline && item?.Id
      ? recordedTracks(getDownloadedItemById(item.Id)?.userData)
      : undefined;
  const {
    defaultAudioIndex,
    defaultBitrate,
    defaultMediaSource,
    defaultSubtitleIndex,
  } = useDefaultPlaySettings(item, settings);

  return useMemo(
    () => ({
      bitrate: defaultBitrate,
      mediaSource: defaultMediaSource ?? undefined,
      subtitleIndex:
        downloadedTracks?.subtitleStreamIndex ??
        defaultSubtitleIndex ??
        SUBTITLES_OFF,
      audioIndex: downloadedTracks?.audioStreamIndex ?? defaultAudioIndex,
    }),
    [
      defaultAudioIndex,
      defaultBitrate,
      defaultSubtitleIndex,
      defaultMediaSource,
      downloadedTracks,
    ],
  );
};

export default useDefaultPlaySettings;

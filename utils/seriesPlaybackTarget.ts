import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import type { TFunction } from "i18next";
import { episodeCode } from "@/utils/episodeLabel";

/**
 * Picks the episode a series-level Play action should target.
 *
 * Episodes must be supplied in playback order. A resumable episode wins,
 * followed by the first unplayed episode, then the first episode when the
 * series is complete.
 */
export const getSeriesPlaybackTarget = (
  episodes: readonly BaseItemDto[],
): BaseItemDto | undefined =>
  episodes.find(
    (episode) =>
      !episode.UserData?.Played &&
      (episode.UserData?.PlaybackPositionTicks ?? 0) > 0,
  ) ??
  episodes.find((episode) => !episode.UserData?.Played) ??
  episodes[0];

/**
 * The TV series page's Play: "Play S1:E3", or "Continue S1:E3" for an
 * episode in progress, and just the verb for one without numbers.
 */
export const seriesPlayLabel = (
  t: TFunction,
  target: BaseItemDto | undefined,
): string => {
  const verb =
    (target?.UserData?.PlaybackPositionTicks ?? 0) > 0
      ? t("home.continue")
      : t("common.play");
  const code = target && episodeCode(target);
  return code ? `${verb} ${code}` : verb;
};

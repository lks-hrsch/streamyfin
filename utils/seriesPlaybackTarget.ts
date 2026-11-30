import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import type { TFunction } from "i18next";
import { episodeCode } from "@/utils/episodeLabel";
import { playableQueueItems } from "@/utils/jellyfin/media/isPlayableItem";

const isSpecial = (episode: BaseItemDto) => episode.ParentIndexNumber === 0;

/**
 * Picks the episode a series-level Play action should target.
 *
 * Episodes must be supplied in playback order. A resumable episode wins,
 * followed by the first unplayed episode, then the first episode when the
 * series is complete. Only among those there is something to play of: a
 * placeholder of a missing episode is never the target, for the phone's Play,
 * the TV's label or the season a series page opens on alike.
 *
 * Specials (season 0) count after every numbered season. The series page
 * sorts them first, and the server's Next up leaves them out unless the
 * server places specials within seasons, so Play would otherwise offer S0:E1
 * beside a Next up that offers S1:E1. A special is still the target when it
 * is in progress, or when nothing numbered is left to play.
 */
export const getSeriesPlaybackTarget = (
  episodes: readonly BaseItemDto[],
): BaseItemDto | undefined => {
  const playable = playableQueueItems(episodes);
  const ordered = [
    ...playable.filter((episode) => !isSpecial(episode)),
    ...playable.filter(isSpecial),
  ];
  return (
    ordered.find(
      (episode) =>
        !episode.UserData?.Played &&
        (episode.UserData?.PlaybackPositionTicks ?? 0) > 0,
    ) ??
    ordered.find((episode) => !episode.UserData?.Played) ??
    ordered[0]
  );
};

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

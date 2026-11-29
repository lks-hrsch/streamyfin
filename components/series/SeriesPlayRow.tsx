import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import type React from "react";
import { useMemo } from "react";
import { View } from "react-native";
import { Text } from "@/components/common/Text";
import { PlayButton } from "@/components/PlayButton";
import { useDefaultPlayOptions } from "@/hooks/useDefaultPlaySettings";
import { useImageColorsReturn } from "@/hooks/useImageColorsReturn";
import { playableQueueItems } from "@/hooks/useShuffleQueue";
import { useVersionPlayItem } from "@/hooks/useVersionPlayItem";
import { useSettings } from "@/utils/atoms/settings";
import { episodeCode } from "@/utils/episodeLabel";
import { getSeriesPlaybackTarget } from "@/utils/seriesPlaybackTarget";

/**
 * The phone series page's Play: the item page's Play button, resume prompt
 * and casting included, for the episode the series is at, named above it. It
 * starts that episode with the version, tracks and quality the episode's own
 * page would. Covered by SeriesPlayRow.test.tsx.
 */
export const SeriesPlayRow: React.FC<{
  item: BaseItemDto;
  /** Every episode of the series in playback order, undefined until known. */
  episodes: BaseItemDto[] | undefined;
}> = ({ item, episodes }) => {
  const { settings } = useSettings();
  const colors = useImageColorsReturn({ item });
  // A placeholder of a missing episode has nothing to play.
  const target = useMemo(
    () => episodes && getSeriesPlaybackTarget(playableQueueItems(episodes)),
    [episodes],
  );
  const selectedOptions = useDefaultPlayOptions(target, settings);
  const { isPending, playItem } = useVersionPlayItem(
    target,
    target?.MediaSources,
    selectedOptions.mediaSource?.Id,
  );

  if (episodes && !playItem) return null;

  return (
    <View className='px-4 mb-4'>
      {/* A space while loading keeps the line's height. */}
      <Text className='opacity-50 mb-2' numberOfLines={1}>
        {target
          ? [episodeCode(target), target.Name].filter(Boolean).join(" · ")
          : " "}
      </Text>
      <View className='flex flex-row'>
        {playItem ? (
          <PlayButton
            item={playItem}
            selectedOptions={selectedOptions}
            colors={colors}
            // The resume point in hand is still the primary version's.
            disabled={isPending}
          />
        ) : (
          // Holds the button's place while the episodes load: Next up below
          // would otherwise jump down when the row appears.
          <View
            testID='series-play-placeholder'
            className='flex-1 h-12 rounded-full bg-neutral-900'
          />
        )}
      </View>
    </View>
  );
};

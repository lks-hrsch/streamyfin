import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import type React from "react";
import { useMemo } from "react";
import { View } from "react-native";
import { cardSubtitle } from "@/components/cards/CardData";
import { Text } from "@/components/common/Text";
import { PlayButton } from "@/components/PlayButton";
import { useDefaultPlayOptions } from "@/hooks/useDefaultPlaySettings";
import { useImageColorsReturn } from "@/hooks/useImageColorsReturn";
import { useVersionPlayItem } from "@/hooks/useVersionPlayItem";
import { useSettings } from "@/utils/atoms/settings";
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
  /** While the episodes load; a failed load leaves them undefined after. */
  isLoading: boolean;
}> = ({ item, episodes, isLoading }) => {
  const { settings } = useSettings();
  const colors = useImageColorsReturn({ item });
  const target = useMemo(
    () => episodes && getSeriesPlaybackTarget(episodes),
    [episodes],
  );
  const selectedOptions = useDefaultPlayOptions(target, settings);
  const { isPending, playItem } = useVersionPlayItem(
    target,
    target?.MediaSources,
    selectedOptions.mediaSource?.Id,
  );

  // Nothing to play, or episodes that failed to load: a placeholder kept
  // after that would read as a disabled Play.
  if (!isLoading && !playItem) return null;

  return (
    <View className='px-4 mb-4'>
      {/* "S1:E3 - Lord Snow", as a card names it. A space while loading
          keeps the line's height. */}
      <Text className='opacity-50 mb-2' numberOfLines={1}>
        {(target && cardSubtitle(target, target.Name ?? "")) || " "}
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

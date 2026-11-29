import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import { useMemo } from "react";
import { useVersionItemState } from "@/hooks/useVersionItem";
import { useDownload } from "@/providers/DownloadProvider";
import { getPlayingRunTimeTicks } from "@/utils/jellyfin/mediaSourceVersion";

/**
 * `useVersionItemState` for a Play button: `playItem` is the item with the
 * selected version's resume point and runtime, which the button shows and
 * resumes from. The item page and the series page's Play hand it over.
 * Covered by useVersionPlayItem.test.tsx.
 *
 * A downloaded item keeps its own: Play can open the download, whose
 * position is the item's, not the selected version's.
 */
export const useVersionPlayItem = (
  item: BaseItemDto | null | undefined,
  mediaSources: MediaSourceInfo[] | null | undefined,
  mediaSourceId: string | null | undefined,
) => {
  const { getDownloadedItemById } = useDownload();
  const isDownloaded = !!item?.Id && !!getDownloadedItemById(item.Id);
  const { versionItem, isPending } = useVersionItemState(
    item,
    mediaSources,
    isDownloaded ? undefined : mediaSourceId,
  );
  const playItem = useMemo(
    () =>
      item && versionItem && versionItem !== item
        ? {
            ...item,
            // A version's resume point is against its own runtime.
            RunTimeTicks: getPlayingRunTimeTicks(item, versionItem),
            UserData: versionItem.UserData,
          }
        : item,
    [item, versionItem],
  );
  return { versionItem, isPending, playItem };
};

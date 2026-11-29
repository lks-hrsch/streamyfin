import type { Href } from "expo-router";
import { useCallback } from "react";
import useRouter from "@/hooks/useAppRouter";
import { getItemNavigation } from "@/utils/itemNavigation";
import { libraryItemOf } from "@/utils/seerr/libraryLinks";
import type { MediaInfo, MediaType } from "@/utils/seerr/types";

/** What a Seerr card knows of its title: enough to tell where it is. */
export interface SeerrTitleRef {
  mediaType?: MediaType | string;
  mediaInfo?: Partial<
    Pick<
      MediaInfo,
      "jellyfinMediaId" | "status" | "jellyfinMediaId4k" | "status4k"
    >
  >;
}

/**
 * Opens a Seerr title the one way the app shows it. A title Seerr has found
 * in the library opens the library's page (libraryItemOf), in the tab the
 * card sits in: that page plays it, lists the episodes, downloads them, and
 * carries Seerr's part as well (the missing seasons, a request, an issue).
 * Seerr's own page is left for a title the library does not have, where a
 * request is all there is to do.
 *
 * Seerr's word is taken as it is, with no lookup in Jellyfin first: Seerr
 * scans as an admin, so it can name an item this user may not open, and that
 * item's page then fails as it did when Seerr's Play button led there.
 */
export const useOpenSeerrTitle = () => {
  const router = useRouter();

  return useCallback(
    (title: SeerrTitleRef | null | undefined, seerrPage: Href) => {
      const inLibrary = libraryItemOf(title);
      router.push(
        inLibrary ? (getItemNavigation(inLibrary) as Href) : seerrPage,
      );
    },
    [router],
  );
};

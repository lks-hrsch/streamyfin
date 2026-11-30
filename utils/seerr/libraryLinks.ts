import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { tmdbIdOf } from "./jellyfinBridge";
import {
  type MediaInfo,
  MediaStatus,
  MediaType,
  type MovieResult,
} from "./types";

/**
 * The phone tabs a Seerr page opens in. The Seerr posters draw nothing in any
 * other (TouchableSeerrRouter, PersonPoster), so a link there would be a
 * heading over an empty row, or a button that does nothing.
 */
const SEERR_PHONE_TABS = ["(home)", "(search)", "(libraries)"];

/** Whether the phone can open Seerr's pages from a tab, by its route group. */
export const opensSeerrPages = (tab: string | undefined): boolean =>
  tab !== undefined && SEERR_PHONE_TABS.includes(tab);

/**
 * The TMDB collection a Jellyfin collection is. Jellyfin's TMDB provider keeps
 * a BoxSet's collection number under the "Tmdb" key a film keeps its own
 * number under (TmdbBoxSetProvider), so only a BoxSet's is a collection's: a
 * UserView opens the same page and carries no such number.
 */
export const seerrCollectionIdOf = (
  item: Pick<BaseItemDto, "Type" | "ProviderIds"> | null | undefined,
): number | undefined => (item?.Type === "BoxSet" ? tmdbIdOf(item) : undefined);

/** The TMDB numbers of Jellyfin films, each once, without the films that have none. */
export const tmdbIdsOf = (
  items: Pick<BaseItemDto, "ProviderIds">[] | null | undefined,
): number[] => [
  ...new Set(
    (items ?? []).flatMap((item) => {
      const id = tmdbIdOf(item);
      return id === undefined ? [] : [id];
    }),
  ),
];

/**
 * The films of a TMDB collection the library lacks, in Seerr's order, which is
 * by release: the ones there is something to do about on Seerr.
 *
 * A film Seerr reports available is in the library somewhere, if not in this
 * collection, and Seerr refuses a request for it, so it is no missing film.
 * Seerr's status is also only what it last read from Jellyfin: it lags a film
 * added since its last scan, and never sees a library it was not told to
 * scan. A film the Jellyfin collection holds (`owned`, by TMDB number) is
 * therefore never missing either, whatever Seerr says about it.
 */
export const missingCollectionParts = (
  parts: MovieResult[] | null | undefined,
  owned: readonly number[],
): MovieResult[] => {
  const held = new Set(owned);
  return (parts ?? []).filter(
    (part) =>
      part.mediaInfo?.status !== MediaStatus.AVAILABLE && !held.has(part.id),
  );
};

/** What a Seerr card or answer knows of a title: enough to tell where it is. */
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
 * Whether Seerr reports a copy of a title in the library, in full or in part:
 * the one reading of a status the routing, the library search and the
 * awaited titles share.
 */
export const isInLibrary = (status: MediaStatus | undefined): boolean =>
  status === MediaStatus.AVAILABLE ||
  status === MediaStatus.PARTIALLY_AVAILABLE;

/**
 * The Jellyfin item a Seerr title is, when Seerr has found it in the library:
 * a card for it opens that item's page, where it plays, as a library card
 * does, and not Seerr's page, which can only request it.
 *
 * Only while Seerr reports it there, in full or in part. Seerr keeps a deleted
 * title's id while the title is fetched again, and that id names an item
 * Jellyfin no longer has. A later request leaves an available title's status
 * as it is, so a series with a season on its way still opens. Seerr keeps a
 * 4K copy apart, with its own status and item: a title the library holds only
 * in 4K is the 4K item.
 */
export const libraryItemOf = (
  title: SeerrTitleRef | null | undefined,
): Pick<BaseItemDto, "Id" | "Type"> | undefined => {
  const media = title?.mediaInfo;
  const id =
    (isInLibrary(media?.status) && media?.jellyfinMediaId) ||
    (isInLibrary(media?.status4k) && media?.jellyfinMediaId4k);
  if (!id) return undefined;
  if (title?.mediaType === MediaType.MOVIE) return { Id: id, Type: "Movie" };
  if (title?.mediaType === MediaType.TV) return { Id: id, Type: "Series" };
  return undefined;
};

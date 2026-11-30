import {
  isInLibrary,
  libraryItemOf,
  missingCollectionParts,
  opensSeerrPages,
  seerrCollectionIdOf,
  tmdbIdsOf,
} from "./libraryLinks";
import { MediaStatus, MediaType, type MovieResult } from "./types";

// A part of a TMDB collection as Seerr sends it: with the library's view of
// the film when Seerr has a record of it, and without one when it has none.
const film = (id: number, status?: MediaStatus): MovieResult => ({
  id,
  title: `Film ${id}`,
  mediaType: MediaType.MOVIE,
  mediaInfo:
    status === undefined
      ? undefined
      : { id: id * 10, tmdbId: id, status, mediaType: MediaType.MOVIE },
});

describe("opensSeerrPages", () => {
  test("opens them from the tabs Seerr's posters lead from", () => {
    expect(opensSeerrPages("(home)")).toBe(true);
    expect(opensSeerrPages("(search)")).toBe(true);
    expect(opensSeerrPages("(libraries)")).toBe(true);
  });

  // Seerr's posters draw nothing there, so a link would lead nowhere.
  test("does not from the other tabs", () => {
    expect(opensSeerrPages("(more)")).toBe(false);
    expect(opensSeerrPages("(tv-watchlists)")).toBe(false);
    expect(opensSeerrPages(undefined)).toBe(false);
  });
});

describe("seerrCollectionIdOf", () => {
  // As a live Jellyfin 12.2 serves The Matrix Collection once its metadata
  // is refreshed: Seerr's GET /collection/2344.
  test("reads a BoxSet's TMDB collection number", () => {
    expect(
      seerrCollectionIdOf({ Type: "BoxSet", ProviderIds: { Tmdb: "2344" } }),
    ).toBe(2344);
  });

  // A UserView opens the same page, and is no TMDB collection.
  test("has none for anything but a BoxSet", () => {
    expect(
      seerrCollectionIdOf({ Type: "UserView", ProviderIds: { Tmdb: "10" } }),
    ).toBeUndefined();
    expect(
      seerrCollectionIdOf({ Type: "Movie", ProviderIds: { Tmdb: "11" } }),
    ).toBeUndefined();
  });

  test("has none for a BoxSet without a TMDB match", () => {
    expect(
      seerrCollectionIdOf({ Type: "BoxSet", ProviderIds: {} }),
    ).toBeUndefined();
    expect(seerrCollectionIdOf(undefined)).toBeUndefined();
  });
});

describe("tmdbIdsOf", () => {
  // A film of the collection carries the collection's number beside its own,
  // as the same server serves The Matrix: Seerr's parts are films.
  test("reads a film's own number, not its collection's", () => {
    expect(
      tmdbIdsOf([{ ProviderIds: { Tmdb: "603", TmdbCollection: "2344" } }]),
    ).toEqual([603]);
  });

  test("gives each film's number once, and leaves out those without", () => {
    expect(
      tmdbIdsOf([
        { ProviderIds: { Tmdb: "11" } },
        { ProviderIds: { Imdb: "tt0080684" } },
        // Two versions of one film, filed as two items.
        { ProviderIds: { Tmdb: "1891" } },
        { ProviderIds: { Tmdb: "1891" } },
      ]),
    ).toEqual([11, 1891]);
    expect(tmdbIdsOf(undefined)).toEqual([]);
  });
});

describe("missingCollectionParts", () => {
  test("keeps every film the library does not have, with its status", () => {
    const parts = [
      film(11, MediaStatus.AVAILABLE),
      film(1891),
      film(1892, MediaStatus.PENDING),
      film(1893, MediaStatus.PROCESSING),
      film(1894, MediaStatus.UNKNOWN),
      film(1895, MediaStatus.DELETED),
      film(140607, MediaStatus.BLOCKLISTED),
    ];

    expect(missingCollectionParts(parts, []).map((part) => part.id)).toEqual([
      1891, 1892, 1893, 1894, 1895, 140607,
    ]);
  });

  // Seerr reads the library on a schedule and only the libraries it scans:
  // a film the Jellyfin collection shows above the row is not missing.
  test("leaves out a film the collection holds, whatever Seerr says", () => {
    const parts = [film(11), film(1891, MediaStatus.PENDING), film(1892)];

    expect(
      missingCollectionParts(parts, [11, 1891]).map((part) => part.id),
    ).toEqual([1892]);
  });

  test("keeps Seerr's order, which is by release", () => {
    const parts = [film(1893), film(1894), film(1895)];

    expect(missingCollectionParts(parts, [])).toEqual(parts);
  });

  test("has none when every film is there, or when Seerr sent no parts", () => {
    expect(
      missingCollectionParts([film(11, MediaStatus.AVAILABLE)], []),
    ).toEqual([]);
    expect(missingCollectionParts(undefined, [])).toEqual([]);
  });
});

describe("isInLibrary", () => {
  test("is a title Seerr reports on the server, in full or in part", () => {
    expect(isInLibrary(MediaStatus.AVAILABLE)).toBe(true);
    expect(isInLibrary(MediaStatus.PARTIALLY_AVAILABLE)).toBe(true);
  });

  test.each([
    MediaStatus.PROCESSING,
    MediaStatus.PENDING,
    MediaStatus.DELETED,
    MediaStatus.BLOCKLISTED,
    MediaStatus.UNKNOWN,
    undefined,
  ])("is not one Seerr reports as %s", (status) => {
    expect(isInLibrary(status)).toBe(false);
  });
});

describe("libraryItemOf", () => {
  const credit = (
    mediaType: MediaType,
    status: MediaStatus | undefined,
    jellyfinMediaId?: string | null,
  ) => ({ id: 1, mediaType, mediaInfo: { status, jellyfinMediaId } });

  test("is the film or the series Seerr has found in Jellyfin", () => {
    expect(
      libraryItemOf(credit(MediaType.MOVIE, MediaStatus.AVAILABLE, "jf-1")),
    ).toEqual({ Id: "jf-1", Type: "Movie" });
    expect(
      libraryItemOf(
        credit(MediaType.TV, MediaStatus.PARTIALLY_AVAILABLE, "jf-2"),
      ),
    ).toEqual({ Id: "jf-2", Type: "Series" });
  });

  // Seerr keeps a deleted title's id while it is fetched again, and a request
  // for it moves it to processing: the item behind the id is gone.
  test.each([
    MediaStatus.DELETED,
    MediaStatus.PROCESSING,
    MediaStatus.PENDING,
    MediaStatus.UNKNOWN,
    undefined,
  ])("is none for a title Seerr reports as %s", (status) => {
    expect(libraryItemOf(credit(MediaType.MOVIE, status, "jf-1"))).toBe(
      undefined,
    );
  });

  test("is none without a Jellyfin id, or without a credit", () => {
    expect(
      libraryItemOf(credit(MediaType.MOVIE, MediaStatus.AVAILABLE, null)),
    ).toBe(undefined);
    expect(libraryItemOf({ mediaType: MediaType.MOVIE })).toBe(undefined);
    expect(libraryItemOf(undefined)).toBe(undefined);
  });

  // A server with a 4K library: Seerr keeps the 4K copy's status and item
  // apart from the other one's, and a title the library holds only in 4K is
  // still in the library.
  test("is the 4K item of a title the library holds only in 4K", () => {
    expect(
      libraryItemOf({
        mediaType: MediaType.MOVIE,
        mediaInfo: {
          status: MediaStatus.UNKNOWN,
          status4k: MediaStatus.AVAILABLE,
          jellyfinMediaId4k: "jf-4k",
        },
      }),
    ).toEqual({ Id: "jf-4k", Type: "Movie" });
    expect(
      libraryItemOf({
        mediaType: MediaType.TV,
        mediaInfo: {
          status: MediaStatus.PROCESSING,
          jellyfinMediaId: "jf-gone",
          status4k: MediaStatus.PARTIALLY_AVAILABLE,
          jellyfinMediaId4k: "jf-4k",
        },
      }),
    ).toEqual({ Id: "jf-4k", Type: "Series" });
  });

  test("prefers the other copy when the library holds both", () => {
    expect(
      libraryItemOf({
        mediaType: MediaType.MOVIE,
        mediaInfo: {
          status: MediaStatus.AVAILABLE,
          jellyfinMediaId: "jf-hd",
          status4k: MediaStatus.AVAILABLE,
          jellyfinMediaId4k: "jf-4k",
        },
      }),
    ).toEqual({ Id: "jf-hd", Type: "Movie" });
  });

  test("is none for a 4K copy that is only on its way", () => {
    expect(
      libraryItemOf({
        mediaType: MediaType.MOVIE,
        mediaInfo: {
          status4k: MediaStatus.PROCESSING,
          jellyfinMediaId4k: "jf-4k-gone",
        },
      }),
    ).toBe(undefined);
  });
});

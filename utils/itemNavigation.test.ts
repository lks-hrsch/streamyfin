import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getItemNavigation } from "./itemNavigation";

describe("getItemNavigation", () => {
  // A Seerr card opens a library title through these two
  // (useOpenSeerrTitle).
  test("opens a series on its page and a film on the item page", () => {
    expect(getItemNavigation({ Id: "jf-got", Type: "Series" })).toEqual({
      pathname: "/series/[id]",
      params: { id: "jf-got" },
    });
    expect(getItemNavigation({ Id: "jf-matrix", Type: "Movie" })).toEqual({
      pathname: "/items/page",
      params: { id: "jf-matrix" },
    });
  });

  test("opens a season on its series' page, at that season", () => {
    expect(
      getItemNavigation({
        Id: "season-2",
        Type: "Season",
        SeriesId: "jf-got",
        IndexNumber: 2,
      }),
    ).toEqual({
      pathname: "/series/[id]",
      params: { id: "jf-got", seasonIndex: "2" },
    });
  });

  // Without its own route a studio fell through to the item page, which has
  // nothing to show for one.
  test("opens a studio's titles rather than an item page", () => {
    const studio: BaseItemDto = { Id: "studio-1", Type: "Studio" };
    expect(getItemNavigation(studio)).toEqual({
      pathname: "/studios/[studioId]",
      params: { studioId: "studio-1" },
    });
  });

  test("leaves a person on the person page", () => {
    expect(getItemNavigation({ Id: "person-1", Type: "Person" })).toEqual({
      pathname: "/persons/[personId]",
      params: { personId: "person-1" },
    });
  });
});

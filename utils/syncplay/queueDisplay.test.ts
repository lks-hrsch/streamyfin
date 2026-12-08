import { makeApi } from "@/test-utils/jellyfinApi";
import { syncPlayQueuePosterUrl, syncPlayQueueSubtitle } from "./queueDisplay";

const api = makeApi();

describe("syncPlayQueuePosterUrl", () => {
  test("shows an episode's series poster", () => {
    const url = syncPlayQueuePosterUrl(api, {
      Id: "episode-1",
      Type: "Episode",
      SeriesId: "series-1",
      SeriesPrimaryImageTag: "series-tag",
      ImageTags: { Primary: "still-tag" },
    });

    expect(url).toContain("/Items/series-1/Images/Primary?");
    expect(url).toContain("tag=series-tag");
  });

  test("shows a film's own poster", () => {
    const url = syncPlayQueuePosterUrl(api, {
      Id: "movie-1",
      Type: "Movie",
      ImageTags: { Primary: "poster-tag" },
    });

    expect(url).toContain("/Items/movie-1/Images/Primary?");
    expect(url).toContain("tag=poster-tag");
  });
});

test("a queued episode names its series, season and number", () => {
  expect(
    syncPlayQueueSubtitle({
      Type: "Episode",
      SeriesName: "Doctor Who",
      ParentIndexNumber: 2,
      IndexNumber: 3,
    }),
  ).toBe("Doctor Who · S2:E3");
});

test("a queued episode without numbers names its series alone", () => {
  expect(
    syncPlayQueueSubtitle({
      Type: "Episode",
      SeriesName: "Doctor Who",
      ParentIndexNumber: 2,
    }),
  ).toBe("Doctor Who");
});

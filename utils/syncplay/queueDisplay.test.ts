import { syncPlayQueueSubtitle } from "./queueDisplay";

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

import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import type { TFunction } from "i18next";
import {
  getSeriesPlaybackTarget,
  seriesPlayLabel,
} from "./seriesPlaybackTarget";

const episode = (
  id: string,
  season: number,
  played: boolean,
  playbackPositionTicks = 0,
  index = 3,
): BaseItemDto => ({
  Id: id,
  ParentIndexNumber: season,
  IndexNumber: index,
  UserData: {
    Key: id,
    Played: played,
    PlaybackPositionTicks: playbackPositionTicks,
  },
});

describe("getSeriesPlaybackTarget", () => {
  test("prefers the episode currently in progress", () => {
    const target = getSeriesPlaybackTarget([
      episode("first-unplayed", 1, false),
      episode("in-progress", 3, false, 10_000),
    ]);

    expect(target?.Id).toBe("in-progress");
    expect(target?.ParentIndexNumber).toBe(3);
  });

  test("falls back through the first unplayed and first episode", () => {
    expect(
      getSeriesPlaybackTarget([
        episode("played", 1, true),
        episode("next", 2, false),
      ])?.Id,
    ).toBe("next");
    expect(
      getSeriesPlaybackTarget([
        episode("first", 1, true),
        episode("second", 2, true),
      ])?.Id,
    ).toBe("first");
  });

  test("returns undefined without episodes", () => {
    expect(getSeriesPlaybackTarget([])).toBeUndefined();
  });

});

describe("seriesPlayLabel", () => {
  // The react-i18next double's t answers with the key.
  const t = ((key: string) => key) as unknown as TFunction;

  test("names the episode Play starts, or continues", () => {
    expect(seriesPlayLabel(t, episode("e3", 1, false))).toBe(
      "common.play S1:E3",
    );
    expect(seriesPlayLabel(t, episode("e3", 1, false, 10_000))).toBe(
      "home.continue S1:E3",
    );
  });

  // It read "Play Sundefined:Eundefined" for an episode the library had not
  // numbered.
  test("leaves the code out for an episode without numbers", () => {
    expect(seriesPlayLabel(t, { Id: "unnumbered", Name: "Pilot" })).toBe(
      "common.play",
    );
  });

  test("is a plain Play before there is an episode", () => {
    expect(seriesPlayLabel(t, undefined)).toBe("common.play");
  });
});

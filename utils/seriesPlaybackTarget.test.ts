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

  // The series page sorts specials (season 0) first, so Play offered S0:E1
  // where the server's Next up, which leaves specials out, offered S1:E1.
  test("passes over unplayed specials for the next numbered season", () => {
    expect(
      getSeriesPlaybackTarget([
        episode("special", 0, false),
        episode("s1e1", 1, false),
      ])?.Id,
    ).toBe("s1e1");
    expect(
      getSeriesPlaybackTarget([
        episode("special", 0, false),
        episode("s1e1", 1, true),
        episode("s1e2", 1, false),
      ])?.Id,
    ).toBe("s1e2");
  });

  test("starts a rewatch at season 1, not at the specials", () => {
    expect(
      getSeriesPlaybackTarget([
        episode("special", 0, true),
        episode("s1e1", 1, true),
        episode("s1e2", 1, true),
      ])?.Id,
    ).toBe("s1e1");
  });

  test("still offers a special once every numbered episode is played", () => {
    expect(
      getSeriesPlaybackTarget([
        episode("special", 0, false),
        episode("s1e1", 1, true),
      ])?.Id,
    ).toBe("special");
    // A series of nothing but specials.
    expect(
      getSeriesPlaybackTarget([
        episode("first", 0, true),
        episode("second", 0, false),
      ])?.Id,
    ).toBe("second");
  });

  // The row filtered them out, but the page's initial season and the TV's
  // label took the raw list: across a season boundary the season opened and
  // the episode named could disagree, and the TV named a missing episode.
  test("never targets a placeholder of a missing episode", () => {
    const missing = {
      ...episode("s1e2", 1, false),
      LocationType: "Virtual",
    } as BaseItemDto;
    expect(
      getSeriesPlaybackTarget([
        episode("s1e1", 1, true),
        missing,
        episode("s2e1", 2, false),
      ])?.Id,
    ).toBe("s2e1");
    expect(getSeriesPlaybackTarget([missing])).toBeUndefined();
  });

  test("continues a special in progress", () => {
    expect(
      getSeriesPlaybackTarget([
        episode("special", 0, false, 10_000),
        episode("s1e1", 1, false),
      ])?.Id,
    ).toBe("special");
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

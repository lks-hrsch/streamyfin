import { act, render, screen } from "@testing-library/react-native";
import { StyleSheet, View } from "react-native";
import { DOWNLOAD_STALL_AFTER_MS } from "@/constants/Downloads";
import { POSTER_ASPECT_RATIO } from "@/constants/Values";
import type { JobStatus } from "@/providers/Downloads/types";
import { clearMmkv } from "@/test-utils/mmkv";
import { QueryWrapper } from "@/test-utils/queryWrapper";
import { storage } from "@/utils/mmkv";

// The provider drives the native downloader; the card reads none of it on render.
jest.mock(
  "@/providers/DownloadProvider",
  () => jest.requireActual("@/test-utils/appProviders").downloadModule,
);

// The card is loaded by the tests, never by a top level import (see the first
// one), so its whole import tree is evaluated inside whichever loads it first: seconds
// on a cold transform cache, past Jest's 5 s default.
const COLD_LOAD_TIMEOUT_MS = 30_000;

const thumbnailJob = {
  id: "ep1",
  itemId: "ep1",
  item: { Id: "ep1", Name: "Pilot", Type: "Episode" },
  status: "downloading",
  progress: 10,
} as JobStatus;

const job = (overrides: Partial<JobStatus> = {}) =>
  ({
    id: "item",
    status: "downloading",
    progress: 86,
    bytesDownloaded: 355 * 1024 * 1024,
    estimatedTotalSizeBytes: 411 * 1024 * 1024,
    speed: 4 * 1024 * 1024,
    lastProgressUpdateTime: new Date(),
    item: { Id: "item", Name: "Episode 5", Type: "Episode" },
    maxBitrate: { key: "Max", value: undefined },
    ...overrides,
  }) as JobStatus;

afterEach(clearMmkv);

describe("DownloadCard", () => {
  // Issue #2253: a card that grew to about three times its height during a
  // download, fixed by closing the app. One way a class ends up empty:
  // NativeWind keeps one style store for the whole session, and a class asked
  // for before the file that holds it has been evaluated stays empty from then
  // on. The downloads page opens late in a session, after other screens have
  // asked for classes by name. Not reproduced on a device; this pins that the
  // box does not depend on it.
  test(
    "sizes the thumbnail by style when a class asked for before its file loaded stays empty",
    async () => {
      storage.set("ep1", "AAAA");
      // Built at runtime and never written whole in this file: Tailwind reads the
      // text of a file, comments included, and would register the class for it.
      const posterAspect = ["aspect", "[10/15]"].join("-");
      await render(<View testID='asked-first' className={posterAspect} />);
      // The setup only means something while the request came back empty: a
      // stylesheet that holds the class by now would let this pass for nothing.
      expect(
        StyleSheet.flatten(screen.getByTestId("asked-first").props.style)
          ?.aspectRatio,
      ).toBeUndefined();
      // Loaded after that request, as the downloads page is opened late in a session.
      const { DownloadCard } =
        require("./DownloadCard") as typeof import("./DownloadCard");

      await render(<DownloadCard process={thumbnailJob} />, {
        wrapper: QueryWrapper,
      });

      const box = StyleSheet.flatten(
        screen.getByTestId("download-thumbnail").props.style,
      );
      expect(box.width).toBe(56);
      expect(box.aspectRatio).toBe(POSTER_ASPECT_RATIO);
    },
    COLD_LOAD_TIMEOUT_MS,
  );
});

describe("DownloadCard speed and stall", () => {
  let DownloadCard: typeof import("./DownloadCard").DownloadCard;

  beforeAll(() => {
    ({ DownloadCard } =
      require("./DownloadCard") as typeof import("./DownloadCard"));
  }, COLD_LOAD_TIMEOUT_MS);

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it("shows the speed while progress arrives", async () => {
    await render(<DownloadCard process={job()} />, { wrapper: QueryWrapper });

    expect(screen.getByText("4.00 MB/s")).toBeTruthy();
    expect(screen.queryByText("home.downloads.stalled")).toBeNull();
  });

  it("swaps the frozen speed for a stalled label once progress stops", async () => {
    await render(<DownloadCard process={job()} />, { wrapper: QueryWrapper });

    await act(async () => {
      jest.advanceTimersByTime(DOWNLOAD_STALL_AFTER_MS);
    });

    expect(screen.getByText("home.downloads.stalled")).toBeTruthy();
    expect(screen.queryByText("4.00 MB/s")).toBeNull();
  });

  // A bare 0 from `speed && ...` is text outside <Text>, which React Native refuses to render.
  it("renders a speed of zero without a stray value", async () => {
    await render(<DownloadCard process={job({ speed: 0 })} />, {
      wrapper: QueryWrapper,
    });

    expect(screen.queryByText("0.00 MB/s")).toBeNull();
    expect(screen.getByText("86%")).toBeTruthy();
  });
});

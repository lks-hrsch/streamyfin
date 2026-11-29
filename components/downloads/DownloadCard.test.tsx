import { render, screen } from "@testing-library/react-native";
import { StyleSheet, View } from "react-native";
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

// The test loads the card itself, so the card's whole import tree is evaluated
// inside it: seconds on a cold transform cache, past Jest's 5 s default.
const COLD_LOAD_TIMEOUT_MS = 30_000;

const job = {
  id: "ep1",
  itemId: "ep1",
  item: { Id: "ep1", Name: "Pilot", Type: "Episode" },
  status: "downloading",
  progress: 10,
} as JobStatus;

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

      await render(<DownloadCard process={job} />, { wrapper: QueryWrapper });

      const box = StyleSheet.flatten(
        screen.getByTestId("download-thumbnail").props.style,
      );
      expect(box.width).toBe(56);
      expect(box.aspectRatio).toBe(POSTER_ASPECT_RATIO);
    },
    COLD_LOAD_TIMEOUT_MS,
  );
});

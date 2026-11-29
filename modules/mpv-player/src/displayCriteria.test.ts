import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (path: string) =>
  readFileSync(join(__dirname, "../ios", path), "utf8");
const renderer = read("MPVLayerRenderer.swift");

const section = (source: string, start: string, end: string) =>
  source.split(start, 2)[1]?.split(end, 1)[0] ?? "";

/**
 * The policy itself is checked by tests/native/DisplayCriteriaPolicyTests.swift. These pin
 * what that check cannot reach, the wiring: which mpv event decides. None of it can be exercised without an Apple TV.
 */
describe("tvOS display criteria detection", () => {
  // mpv has no video-params/primaries at file-loaded, so a read there takes every HDR file for
  // SDR and clears the criteria. They are complete from the first reconfig.
  it("decides on the video reconfig, not at file-loaded", () => {
    expect(
      section(
        renderer,
        "case MPV_EVENT_VIDEO_RECONFIG:",
        "case MPV_EVENT_START_FILE:",
      ),
    ).toMatch(/#if os\(tvOS\)\s+(?:\/\/[^\n]*\s+)*detectHDRMode\(\)\s+#endif/);
    expect(
      section(renderer, "case MPV_EVENT_FILE_LOADED:", "case MPV_EVENT_SEEK:"),
    ).not.toContain("detectHDRMode()");
  });

  // The two reconfigs at the start of a file are one report, and the next file reports again.
  it("reports once per file", () => {
    expect(
      section(
        renderer,
        "case MPV_EVENT_START_FILE:",
        "case MPV_EVENT_FILE_LOADED:",
      ),
    ).toContain("lastDetectedDisplay = nil");
    expect(
      section(renderer, "private func detectHDRMode()", "// MARK: - Technical"),
    ).toMatch(
      /guard let detection = DisplayCriteriaPolicy\.report\([\s\S]*?else \{ return \}\s+lastDetectedDisplay = detection/,
    );
  });

  // A rate or a gamma missing at the reconfigs is asked for again, until there is a rate.
  it("looks again at playback restart only while the rate is unknown", () => {
    expect(
      section(
        renderer,
        "case MPV_EVENT_PLAYBACK_RESTART:",
        "let generation = activeLoadGeneration",
      ),
    ).toMatch(
      /#if os\(tvOS\)[\s\S]*?\(lastDetectedDisplay\?\.fps \?\? 0\) <= 0 \{\s+detectHDRMode\(\)\s+\}\s+#endif/,
    );
  });

  // The last reconfig of a file has no params at all: nothing is said, not "SDR".
  it("says nothing while the params are not there", () => {
    expect(
      section(renderer, "private func detectHDRMode()", "guard let detection"),
    ).toMatch(
      /guard let hdrMode = DisplayCriteriaPolicy\.dynamicRange\([\s\S]*?else \{ return \}/,
    );
  });
});

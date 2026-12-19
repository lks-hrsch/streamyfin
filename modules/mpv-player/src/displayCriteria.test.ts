import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (path: string) =>
  readFileSync(join(__dirname, "../ios", path), "utf8")
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");

const renderer = read("MPVLayerRenderer.swift");
const controller = read("NativePlayer/NativePlayerViewController.swift");
const embeddedHost = read("MpvPlayerView.swift");

const section = (source: string, start: string, end?: string) => {
  const after = source.split(start, 2)[1] ?? "";
  if (!end) return after;
  return after.split(end, 1)[0] ?? "";
};

/**
 * The detector itself is checked by tests/native/DisplayCriteriaTests.swift. These pin what
 * that check cannot reach, the wiring: which mpv events detect, and when the display is asked
 * for and given back. None of it can be exercised without an Apple TV.
 */
describe("tvOS display criteria detection", () => {
  // mpv has no video-params/primaries at FILE_LOADED, so a read there misses HDR; VIDEO_RECONFIG has them.
  it("detects on VIDEO_RECONFIG, not at FILE_LOADED", () => {
    expect(
      section(
        renderer,
        "case MPV_EVENT_VIDEO_RECONFIG:",
        "case MPV_EVENT_START_FILE:",
      ),
    ).toContain("detectHDRMode()");
    expect(
      section(renderer, "case MPV_EVENT_FILE_LOADED:", "case MPV_EVENT_SEEK:"),
    ).not.toContain("detectHDRMode()");
  });

  // A rate or colour param missing at the reconfigs can arrive by PLAYBACK_RESTART; stop once a rate is known.
  it("looks again at PLAYBACK_RESTART only while rate is unknown", () => {
    expect(
      section(
        renderer,
        "case MPV_EVENT_PLAYBACK_RESTART:",
        "let generation = activeLoadGeneration",
      ),
    ).toMatch(
      /if !displayCriteriaDetector\.hasFrameRate \{\s+detectHDRMode\(\)\s+\}/,
    );
  });
});

describe("tvOS display criteria in the players", () => {
  // An apply with missing rate or format description must leave the display alone instead of resetting it.
  it("never resets the display from apply", () => {
    const controllerApply = section(
      controller,
      "private func applyDisplayCriteria(",
      "private func resetDisplayCriteria()",
    );
    const viewApply = section(
      embeddedHost,
      "func setDisplayCriteria(for",
      "private static let displayCriteriaResetGrace",
    );
    expect(controllerApply).toContain("AVDisplayCriteria");
    expect(controllerApply).not.toContain("preferredDisplayCriteria = nil");
    expect(viewApply).toContain("AVDisplayCriteria");
    expect(viewApply).not.toContain("preferredDisplayCriteria = nil");
  });

  // router.replace mounts the next view before it detects, so claiming ownership in didMoveToWindow prevents the old view's grace reset from blanking the TV twice.
  it("takes ownership in didMoveToWindow before applying criteria", () => {
    expect(
      section(
        embeddedHost,
        "override func didMoveToWindow()",
        "func setNowPlayingMetadata",
      ),
    ).toMatch(
      /if window != nil \{\s+DisplayOwner\.current = self[\s\S]*?setDisplayCriteria\(/,
    );
  });

  // Only the current owner may reset after the grace delay, and not if another player took over or the view re-entered a window.
  it("releases the display only for the owner after the grace delay", () => {
    const release = section(
      embeddedHost,
      "private func releaseDisplayCriteria(of window: UIWindow)",
    );
    expect(release).toMatch(
      /DisplayOwner\.current === self[\s\S]*?asyncAfter[\s\S]*?owner !== self[\s\S]*?self\?\.window != nil[\s\S]*?preferredDisplayCriteria = nil/,
    );
  });

  // deinit runs with no window left, so the embedded view must release in willMove(toWindow:) when leaving its window.
  it("releases in willMove(toWindow:) and not in deinit", () => {
    expect(
      section(
        embeddedHost,
        "override func willMove(toWindow",
        "override func didMoveToWindow()",
      ),
    ).toMatch(
      /if newWindow == nil, let oldWindow = window \{\s+releaseDisplayCriteria\(of: oldWindow\)/,
    );
    expect(
      section(
        embeddedHost,
        "deinit {",
        "extension MpvPlayerView: PlayerEngineDelegate",
      ),
    ).not.toContain("DisplayCriteria");
  });

  // The native player must claim ownership when appearing and applying, and never apply after viewWillDisappear.
  it("takes ownership in viewDidAppear and applies only while visible", () => {
    expect(
      section(
        controller,
        "override func viewDidAppear(",
        "override func viewWillDisappear(",
      ),
    ).toMatch(/DisplayOwner\.current = self[\s\S]*?applyDisplayCriteria\(/);
    const apply = section(
      controller,
      "private func applyDisplayCriteria(",
      "private func resetDisplayCriteria()",
    );
    expect(apply).toMatch(
      /guard #available\(tvOS 17\.0, \*\), isViewVisible, let window = view\.window/,
    );
    expect(apply).toMatch(
      /preferredDisplayCriteria = AVDisplayCriteria[\s\S]*?DisplayOwner\.current = self/,
    );
  });

  // Keeping pendingDisplayCriteria lets a view that regains a window or controller that reappears ask again.
  it("never forgets the last detection in either player", () => {
    expect(controller).not.toContain("pendingDisplayCriteria = nil");
    expect(embeddedHost).not.toContain("pendingDisplayCriteria = nil");
  });
});

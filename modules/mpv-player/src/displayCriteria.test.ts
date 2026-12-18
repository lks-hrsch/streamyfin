import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (path: string) =>
  readFileSync(join(__dirname, "../ios", path), "utf8");
const renderer = read("MPVLayerRenderer.swift");
const controller = read("NativePlayer/NativePlayerViewController.swift");
const embeddedHost = read("MpvPlayerView.swift");
const policy = read("DisplayCriteriaPolicy.swift");

const section = (source: string, start: string, end: string) =>
  source.split(start, 2)[1]?.split(end, 1)[0] ?? "";

/**
 * The policy itself is checked by tests/native/DisplayCriteriaPolicyTests.swift. These pin
 * what that check cannot reach, the wiring: which mpv event decides, and when the display is
 * asked and given back. None of it can be exercised without an Apple TV.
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
    ).toMatch(
      /#if os\(tvOS\)\s+(?:\/\/[^\n]*\n\s*)*detectHDRMode\(\)\s+#endif/,
    );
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

describe("tvOS display criteria in the players", () => {
  it("asks the display from the native player only while it is on screen", () => {
    expect(
      section(
        controller,
        "private func applyDisplayCriteria()",
        "private func resetDisplayCriteria()",
      ),
    ).toMatch(
      /guard #available\(tvOS 17\.0, \*\), isViewVisible, let window = view\.window/,
    );
    expect(controller).toMatch(
      /viewModel\.onHDRModeDetected = \{ \[weak self\] mode, fps in\s+self\?\.lastDetectedDisplay = [^\n]+\s+self\?\.applyDisplayCriteria\(\)/,
    );
  });

  // The stream starts before the controller is presented, so a detection can come with no window.
  it("asks again once it has appeared, and gives the display back as it goes", () => {
    expect(
      section(
        controller,
        "override func viewDidAppear(",
        "override func viewWillDisappear(",
      ),
    ).toMatch(/#if os\(tvOS\)[\s\S]*?applyDisplayCriteria\(\)/);
    expect(
      section(
        controller,
        "override func viewWillDisappear(",
        "// MARK: - tvOS remote input",
      ),
    ).toMatch(/#if os\(tvOS\)\s+resetDisplayCriteria\(\)\s+#endif/);
  });

  // deinit runs with no window left, so a reset there reached no display manager at all.
  it("gives the display back from the embedded view when it leaves its window", () => {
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
      section(embeddedHost, "deinit {", "// MARK: - PlayerEngineDelegate"),
    ).not.toContain("DisplayCriteria");
  });

  // router.replace takes the old player down while the next one starts, often for longer than the
  // grace delay on a transcode. Owning the display only from its first detection, the next view
  // let the old one reset it in between: content mode, default, content mode, the TV blanked twice.
  it("gives the display to the view on screen, and lets only that one give it back after a grace delay", () => {
    expect(
      section(
        embeddedHost,
        "override func didMoveToWindow()",
        "// MARK: - Now Playing Info",
      ),
    ).toMatch(
      /if window != nil \{\s+(?:\/\/[^\n]*\n\s*)*DisplayCriteriaPolicy\.owner = self\s+applyDisplayCriteria\(\)/,
    );
    const release = section(
      embeddedHost,
      "func releaseDisplayCriteria(of window: UIWindow)",
      "\n}\n#endif",
    );
    expect(release).toContain("DisplayCriteriaPolicy.owner === self");
    expect(release).toMatch(
      /asyncAfter\(deadline: \.now\(\) \+ Self\.displayCriteriaResetGrace\)[\s\S]*?owner !== self[\s\S]*?self\?\.window != nil[\s\S]*?DisplayCriteriaPolicy\.reset\(window\)/,
    );
    expect(
      section(
        embeddedHost,
        "func applyDisplayCriteria()",
        "func releaseDisplayCriteria",
      ),
    ).toContain("DisplayCriteriaPolicy.owner = self");
  });

  it("asks again when the embedded view gets a window after the detection", () => {
    expect(
      section(
        embeddedHost,
        "override func didMoveToWindow()",
        "// MARK: - Now Playing Info",
      ),
    ).toMatch(
      /if window != nil \{\s+(?:\/\/[^\n]*\n\s*)*(?:DisplayCriteriaPolicy\.owner = self\s+)?applyDisplayCriteria\(\)/,
    );
  });

  // Leaving the JS player and starting the native one within the grace delay: the view's reset
  // wiped what the native player asked for, and its lastDisplayPlan never asked again.
  it("shares the owner with the native player", () => {
    expect(policy).toContain("@MainActor static weak var owner: AnyObject?");
    expect(embeddedHost).not.toContain("displayCriteriaOwner");
    expect(
      section(
        controller,
        "override func viewDidAppear(",
        "override func viewWillDisappear(",
      ),
    ).toMatch(
      /#if os\(tvOS\)[\s\S]*?DisplayCriteriaPolicy\.owner = self\s+(?:\/\/[^\n]*\n\s*)*applyDisplayCriteria\(\)/,
    );
    expect(
      section(
        controller,
        "private func applyDisplayCriteria()",
        "private func resetDisplayCriteria()",
      ),
    ).toMatch(
      /DisplayCriteriaPolicy\.apply\(plan, to: window\)[\s\S]*?DisplayCriteriaPolicy\.owner = self/,
    );
  });

  // SDR whose rate is not known yet has no plan. It reset the display, so a file swapped in place
  // with no container-fps at its first reconfig dropped the TV to its default mode, then switched
  // again once the rate came. Unknown means do nothing; resets belong to a player leaving.
  it("leaves the display as it is while there is no plan", () => {
    const apply = section(policy, "static func apply(", "static func reset(");
    expect(apply).toContain("guard let plan else { return }");
    expect(apply).not.toContain("reset(");
    expect(
      section(
        controller,
        "private func applyDisplayCriteria()",
        "private func resetDisplayCriteria()",
      ),
    ).toMatch(
      /guard let plan = DisplayCriteriaPolicy\.plan\([^)]*\),\s+plan != lastDisplayPlan\s+else \{ return \}/,
    );
  });

  it("builds the request in one place for both players", () => {
    expect(policy).toContain("CMVideoFormatDescriptionCreate");
    expect(controller).not.toContain("CMVideoFormatDescriptionCreate");
    expect(embeddedHost).not.toContain("CMVideoFormatDescriptionCreate");
    expect(controller).toContain(
      "DisplayCriteriaPolicy.apply(plan, to: window)",
    );
    expect(embeddedHost).toContain(
      "DisplayCriteriaPolicy.apply(plan, to: window)",
    );
  });
});

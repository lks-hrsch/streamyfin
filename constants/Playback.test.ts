import { declared, readSource } from "@/test-utils/nativeSource";
import { MPV_LOAD_FAILURE_CODES, MPV_LOAD_TIMEOUT_MS } from "./Playback";

const IOS = "modules/mpv-player/ios";

// The native renderers arm the load timeout themselves, so they give up on a
// stream as late as the constant says. Nothing but this test keeps the native
// copies in step.
describe("native mirrors of constants/Playback.ts", () => {
  test("the iOS renderer gives up on a load after MPV_LOAD_TIMEOUT_MS", () => {
    expect(
      declared(`${IOS}/MPVLoadOutcome.swift`, /timeoutMs = ([\d_]+)/),
    ).toBe(MPV_LOAD_TIMEOUT_MS);
  });

  // The codes are what the renderers send and what JS and the overlays match,
  // so a code spelt differently on one side would be shown as raw text and
  // reported to Sentry.
  test("the iOS load failures send MPV_LOAD_FAILURE_CODES", () => {
    const source = readSource(`${IOS}/MPVLoadOutcome.swift`);
    for (const code of MPV_LOAD_FAILURE_CODES) {
      expect(source).toContain(`"${code}"`);
    }
  });
});

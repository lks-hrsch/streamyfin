import { declared, readSource } from "@/test-utils/nativeSource";
import { MPV_LOAD_FAILURE_CODES, MPV_LOAD_TIMEOUT_MS } from "./Playback";

const ANDROID =
  "modules/mpv-player/android/src/main/java/expo/modules/mpvplayer";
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

  test("the Android renderer gives up on a load after MPV_LOAD_TIMEOUT_MS", () => {
    expect(
      declared(
        `${ANDROID}/MPVLayerRenderer.kt`,
        /LOAD_TIMEOUT_MS: Long = ([\d_]+)L/,
      ),
    ).toBe(MPV_LOAD_TIMEOUT_MS);
  });

  // The codes are what the renderers send and what JS and the overlays match,
  // so a code spelt differently on one side would be shown as raw text and
  // reported to Sentry.
  test.each([
    ["iOS", `${IOS}/MPVLoadOutcome.swift`],
    ["Android", `${ANDROID}/MpvLoadFailure.kt`],
  ])("the %s load failures send MPV_LOAD_FAILURE_CODES", (_, path) => {
    const source = readSource(path);
    for (const code of MPV_LOAD_FAILURE_CODES) {
      expect(source).toContain(`"${code}"`);
    }
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MPV_LOAD_FAILED_MESSAGE, MPV_LOAD_TIMEOUT_MS } from "./Playback";

const IOS = "modules/mpv-player/ios/MpvLoadFailure.swift";
const ANDROID =
  "modules/mpv-player/android/src/main/java/expo/modules/mpvplayer/MPVLayerRenderer.kt";

const read = (path: string) =>
  readFileSync(join(__dirname, "..", path), "utf8");

/** The first regex capture from a native declaration. */
const declared = (path: string, pattern: RegExp): string => {
  const match = read(path).match(pattern);
  if (!match) throw new Error(`${pattern} not found in ${path}`);
  return match[1];
};

const declaredNumber = (path: string, pattern: RegExp): number =>
  Number(declared(path, pattern).replaceAll("_", ""));

// Both mpv renderers share the load timeout and the failure message that JS
// keeps out of Sentry. Nothing but this test keeps the native copies in step.
describe("native mirrors of constants/Playback.ts", () => {
  test("iOS waits MPV_LOAD_TIMEOUT_MS for a load", () => {
    const value = declaredNumber(IOS, /timeoutMs = ([\d_]+)/);
    expect(value).toBe(MPV_LOAD_TIMEOUT_MS);
  });

  test("Android waits MPV_LOAD_TIMEOUT_MS for a load", () => {
    const value = declaredNumber(ANDROID, /LOAD_TIMEOUT_MS = ([\d_]+)L/);
    expect(value).toBe(MPV_LOAD_TIMEOUT_MS);
  });

  test("iOS reports MPV_LOAD_FAILED_MESSAGE on a failed open", () => {
    const value = declared(IOS, /static let message = "([^"]*)"/);
    expect(value).toBe(MPV_LOAD_FAILED_MESSAGE);
  });

  test("Android reports MPV_LOAD_FAILED_MESSAGE on a failed open", () => {
    const value = declared(ANDROID, /LOAD_FAILED_ERROR = "([^"]*)"/);
    expect(value).toBe(MPV_LOAD_FAILED_MESSAGE);
  });
});

import { Platform } from "react-native";
import {
  isRefreshControlSupported,
  refreshControlIfSupported,
} from "./refreshControl";

const original = { OS: Platform.OS, Version: Platform.Version };

const setPlatform = (os: string, isMacCatalyst: boolean, version: string) => {
  Object.defineProperty(Platform, "OS", { value: os, configurable: true });
  Object.defineProperty(Platform, "isMacCatalyst", {
    value: isMacCatalyst,
    configurable: true,
  });
  Object.defineProperty(Platform, "Version", {
    value: version,
    configurable: true,
  });
};

describe("isRefreshControlSupported", () => {
  afterEach(() => setPlatform(original.OS, false, String(original.Version)));

  it("allows it on iOS and Android", () => {
    setPlatform("ios", false, "18.7");
    expect(isRefreshControlSupported()).toBe(true);
    setPlatform("android", false, "35");
    expect(isRefreshControlSupported()).toBe(true);
  });

  // UIKit throws on UIRefreshControl in the Mac idiom before macOS 27: the
  // TestFlight Mac build crashed on launch on macOS 15.7.4.
  it.each(["15.7.4", "15.8.2", "26.1"])(
    "leaves it out on the Mac on macOS %s",
    (version) => {
      setPlatform("ios", true, version);
      expect(isRefreshControlSupported()).toBe(false);
    },
  );

  it.each(["27.0", "27.2", "28.1"])(
    "allows it on the Mac on macOS %s",
    (version) => {
      setPlatform("ios", true, version);
      expect(isRefreshControlSupported()).toBe(true);
    },
  );

  it("leaves it out on the Mac when the version does not parse", () => {
    setPlatform("ios", true, "");
    expect(isRefreshControlSupported()).toBe(false);
  });

  it("drops the control only where it is unsupported", () => {
    const control = { refreshing: false };
    setPlatform("ios", true, "15.7.4");
    expect(refreshControlIfSupported(control)).toBeUndefined();
    setPlatform("ios", true, "27.2");
    expect(refreshControlIfSupported(control)).toBe(control);
  });
});

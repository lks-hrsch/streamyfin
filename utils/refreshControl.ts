import { Platform } from "react-native";

/**
 * The first macOS on which a Mac idiom app may use UIRefreshControl. Before
 * it, UIKit throws the moment one is attached to a scroll view
 * (`_throwForUnsupportedMacIdiomBehaviorWithReason:`), and the uncaught
 * exception ends the app: the Mac build crashed on macOS 15 as soon as Home
 * mounted its pull to refresh. Apple lists the support among UIKit's
 * June 2026 updates; macOS 26 is not known to have it, so it stays off there.
 */
export const MAC_IDIOM_REFRESH_CONTROL_MIN_MACOS = 27;

/**
 * Whether a scroll view may carry a RefreshControl here. Everything but the
 * Mac build may. The Mac build runs in the Mac idiom (`withMacCatalyst`), where
 * Platform.Version is the macOS version (27.2 on macOS 27.2); a version that
 * does not parse counts as too old, since guessing wrong crashes the app.
 */
export const isRefreshControlSupported = (): boolean => {
  if (Platform.OS !== "ios" || !Platform.isMacCatalyst) return true;
  const major = Number.parseInt(String(Platform.Version), 10);
  return Number.isFinite(major) && major >= MAC_IDIOM_REFRESH_CONTROL_MIN_MACOS;
};

/**
 * Passes a scroll view's `refreshControl` through where it is supported and
 * leaves it out where attaching it would crash, so the list simply has no pull
 * to refresh there.
 */
export const refreshControlIfSupported = <T>(control: T): T | undefined =>
  isRefreshControlSupported() ? control : undefined;

# Mac Catalyst Build

**Date**: 2026-10-08
**Category**: build
**Key files**: `plugins/withMacCatalyst.ts`, `plugins/mac-catalyst/macEntitlements.ts`, `scripts/ios/mpvkit-catalyst.ts`, `scripts/ios/build-mac.ts`, `app.config.ts`, `modules/mpv-player/ios/MpvPlayer.podspec`, `patches/react-native-tvos@0.88.1-0.patch`

## Detail

The native Mac app is the iOS target built for Mac Catalyst, opt-in through
`STREAMYFIN_MAC_CATALYST=1` (`bun run prebuild:mac`, then `bun run mac`). The regular iOS
and tvOS prebuilds never load the Mac plugin. Every fix below was a build or launch failure
first; they are not cosmetic:

- **MPVKit has no Catalyst slice.** `scripts/ios/mpvkit-catalyst.ts` derives one from the
  arm64 iOS slice by rewriting each object's platform (LC_BUILD_VERSION 2 → 6; the Rust
  objects' LC_VERSION_MIN_IPHONEOS becomes a same-sized LC_SOURCE_VERSION) and adds a stub for
  the five OpenGL ES symbols of mpv's iOS GL interop, which Catalyst lacks and the app never
  reaches (vo=avfoundation). Hence **Apple Silicon only** (`EXCLUDED_ARCHS[sdk=macosx*]`).
  The real fix is a `maccatalyst` slice in the streamyfin/MPVKit release.
- **Pods need `IPHONEOS_DEPLOYMENT_TARGET[sdk=macosx*]`.** Xcode maps the iOS target to
  macOS through the SDK's version table; 15.1 (React Native's pods) is not in it and falls
  back to macOS 10.15, which the SDK rejects.
- **Sentry picks the AppKit slice.** @sentry/react-native keys its xcframework slices by SDK
  and maps Catalyst to a `maccatalyst` SDK that does not exist; a post_integrate hook points
  `FRAMEWORK_SEARCH_PATHS[sdk=macosx*]` at the Catalyst slice.
- **Not available on Catalyst:** Google Cast (no SDK slice; `MpvPlayer.podspec` drops the
  `google-cast-sdk` dependency under `STREAMYFIN_MAC_CATALYST`, `ios/Cast` compiles its tvOS
  stub, `isCastAvailable()` answers false and the header cast buttons are not mounted), expo-camera (VisionKit scanner;
  excluded at `use_expo_modules!`), ActivityKit and `BGContinuedProcessingTask` in the
  background downloader (`!targetEnvironment(macCatalyst)`).
- **react-native-track-player** needs `CoreAudio` imported implicitly (`-import-module`).
- **Reanimated 4.7 imports AppKit on Catalyst.** `REAReducedMotion.h` imported AppKit
  whenever the header exists, and on Catalyst it does. AppKit pulls in QuickDraw's global
  `Rect` and `Point`, which clash with `facebook::react::Rect` in `NativeProxy.mm`: hundreds
  of "reference to 'Rect' is ambiguous" errors, and the build stops. Every Mac build since
  Expo SDK 58 failed on it (Release #27). `patches/react-native-reanimated@4.7.1.patch`
  imports AppKit only where UIKit is missing; recheck it when Reanimated is bumped.
- **React Native's ReactNativeDependencies.framework** Catalyst slice has its bundle symlinks
  materialized as copies; codesign calls it ambiguous. The embed script relinks the app's copy.
  The prebuilt **React.framework** (React-Core-prebuilt, since SDK 58) keeps its links but
  leaves `PrivacyInfo.xcprivacy` and `RCTI18nStrings.bundle` at the top: "unsealed contents
  present in the root directory of an embedded framework". The same embed-script function
  moves loose top-level entries into `Versions/A/Resources`, links intact or not.
- **Tab switches never reached JS** (every tab but the first stayed blank): in the Mac
  idiom the tab bar is a toolbar control; selecting there calls neither `shouldSelect`
  delegate method react-native-bottom-tabs listened to, nor moves SwiftUI's selection
  binding. Only `didSelectTab` fires. Until Expo SDK 58 a patch to react-native-bottom-tabs
  forwarded it on Catalyst. Since SDK 58 the tabs are Expo Router's `NativeTabs`, whose
  `RNSTabBarController` (react-native-screens) handles `didSelectTab` itself, so no patch
  is carried; confirm on a Mac build if tabs go blank again.
- **macOS 27 requires the UIScene lifecycle** at launch. The app adopts it for every iOS
  build through `expo-build-properties` `ios.enableSceneSupport`; the Mac build must not
  declare its own `UIApplicationSceneManifest`, or that option refuses to prebuild.
- `expo-build-properties` writes `EXPO_USE_PRECOMPILED_MODULES` itself, so precompiled
  modules are switched off in its options (app.config.ts), not in the Podfile properties.
- **The Mac plugin's mods must run last.** Expo runs a mod type's plugins in reverse
  list order, so `app.config.ts` puts `withMacCatalyst` first (`unshift`). Pushed last, its
  mods run before every other plugin's and see neither the Live Activity widget extension it
  filters to iOS nor the final entitlements it derives the Mac's from.
- **The Mac signs with its own entitlements** (`<Project>.macos.entitlements`, wired through
  `CODE_SIGN_ENTITLEMENTS[sdk=macosx*]`, derived in `plugins/mac-catalyst/macEntitlements.ts`).
  A Mac App Store build needs App Sandbox, and the sandbox blocks networking without
  `network.client`. The iOS App Group is dropped: it only shares state with the Live Activity
  widget, which the Mac lacks, and a Mac App Group needs the team-prefixed form. Push becomes
  `com.apple.developer.aps-environment`, the macOS key. The iOS-only Info.plist keys (Live
  Activities, the App Group id) are removed too, so the downloader falls back to standard
  defaults.
- **Archive with system tools first in PATH.** `bun run mac --archive` runs Xcode's
  install step, which calls `chown -RH` through PATH. GNU coreutils' chown (a Nix or Homebrew
  profile ahead of `/usr/sbin`) fails on the dangling symlinks in
  `ReactCodegen.framework` with "cannot dereference", so the archive fails on
  `SetOwnerAndGroup`. BSD chown does not; run it as
  `PATH="/usr/bin:/bin:/usr/sbin:/sbin:$PATH" bun run mac --archive`.
- **Build outside the checkout.** `bun run mac` builds, archives and exports into
  `~/Library/Developer/Xcode/DerivedData/streamyfin-mac`, not `ios/build`. With the checkout
  in `~/Documents` (iCloud Desktop & Documents), the bundle's files pick up extended
  attributes and codesign fails with "resource fork, Finder information, or similar detritus
  not allowed".
- **Development signing registers the Mac.** A development profile only covers Macs in the
  team's device list, so the build passes `-allowProvisioningDeviceRegistration` (it only
  takes effect with `-allowProvisioningUpdates`); without it a Mac the team has not seen
  fails with "Device ... isn't registered".
- **SwiftUI menus keep only text from their label on the Mac.** @expo/ui's `Menu` with a
  React Native view as label draws as a bordered pull-down button with nothing in it.
  `PlatformDropdown` gives it `menuStyle("button")`, `buttonStyle("plain")` and
  `menuIndicator("hidden")` on the Mac, so the trigger draws itself as on iOS.
- **Header items live in the window toolbar.** A React Native `Modal` presented from a header
  button never appears there, and the button group goes blank: present from the root instead
  (the global sheet, see `PlayInRemoteSession`). And a menu opened in a modal over a screen
  left that screen's toolbar items (back button included) missing after the modal closed,
  until a scroll rebuilt them; `patches/react-native-screens@4.30.1.patch` re-applies the
  header config on `viewDidAppear`, Catalyst only.
- **The toolbar draws header pills at a fixed 36pt height.** A lone glyph button came out as
  a standing capsule; `HeaderButton` pads a lone icon to that height on the Mac.
- **SwiftUI's glass and glass-prominent button styles look alike on the Mac**, so a selected
  glass-prominent button shows no selection there (the search screen's former Library/Discover
  toggle did); use plain pills on the Mac for anything that marks a selection.
- **Locally signed builds have no Keychain.** Signed with a personal team, the Mac build gets no
  `application-identifier` entitlement, so `expo-secure-store` fails with "A required
  entitlement is not present" (stored passwords, the Seerr sign-in fallback). A build signed
  with a provisioning profile (TestFlight) carries it.
- **No RefreshControl before macOS 27.** UIKit only supports UIRefreshControl (and
  UIStepper) in the Mac idiom since its June 2026 updates. On an older macOS, attaching one
  (`RefreshControl` → `RCTPullToRefreshViewComponentView _attach` → `setRefreshControl:`)
  throws from `_throwForUnsupportedMacIdiomBehaviorWithReason:` and the app ends: the
  TestFlight build crashed on launch on macOS 15.7.4 as soon as Home mounted. A build on
  macOS 27 never shows it. `patches/react-native-tvos@0.88.1-0.patch` leaves the control out
  where React Native's `ScrollView` already does for tvOS, on the Mac below macOS 27 or when
  `Platform.Version` does not parse, so every scroll view is covered: `FlatList`,
  `SectionList` and FlashList's `onRefresh` render through it too, no call site needs a
  wrapper. On a react-native-tvos bump, regenerate it: `bun patch react-native`, re-apply,
  `bun patch --commit 'node_modules/react-native'`. The key is the fork's name
  (`react-native-tvos@<version>`); bun silently skips one under the alias
  (`react-native@…`), and `scripts/check-patched-deps.ts` fails CI on either a stale or an
  alias key. `patches/react-native-tvos.test.tsx` renders the real `ScrollView` and fails if
  the patch is gone.

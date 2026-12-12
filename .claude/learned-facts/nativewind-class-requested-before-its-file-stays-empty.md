# A NativeWind Class Asked For Before Its File Has Run Stays Empty

**Date**: 2026-11-29
**Category**: ui
**Key files**: `node_modules/nativewind/dist/style-sheet/runtime.js` (`upsertAtomicStyle`), `components/posters/SeerrPoster.tsx`, `components/downloads/DownloadCard.test.tsx`, `node_modules/expo-router/build/getRoutesCore.js`

## Detail

NativeWind 2 keeps one style store for the whole session. The Babel plugin ends every file with a `NativeWindStyleSheet.create(...)` that registers the file's classes when the module runs, while a class is looked up whenever an element renders it. `upsertAtomicStyle(className)` begins with `if (this.snapshot[className]) return this.snapshot[className];`, and for a class nothing has registered yet it caches the shared empty array under that name. When the file that does hold the class runs later, `create` calls `upsertAtomicStyle` again and gets the cached empty entry back: `this.styles[className]` is registered and never read. The class is empty for every file, until the process ends.

So a class asked for before any file holding it has been evaluated poisons all of them. A class built at runtime is such a request by construction, since no stylesheet can hold it: `SeerrPoster` built `` `aspect-[${ratio}]` ``, and `aspect-[10/15]` is also written whole in `DownloadCard`, `GridSkeleton` and the Seerr title page. Build no class name from a variable, and size a box whose layout depends on it (a width and ratio, a thumbnail) by `style`.

A dev build hides it. Expo Router (`sync` import mode, which this app uses) calls `validateRouteTreeExports` only when `NODE_ENV === 'development'`, and that loads every route module at startup, so every route's stylesheet is registered before anything renders. A release build evaluates a route when it is first needed, and a component imported by one (`inlineRequires` in `metro.config.js`) on first use, so a screen opened late in a session can find its class already poisoned.

## Evidence

- The mechanism, with the real `StyleSheetRuntime` in Node: a stylesheet registered first gives `aspectRatio`; a runtime request first, then the same stylesheet, gives none while `styles["aspect-[10/15]"]` is registered.
- In Jest, `components/downloads/DownloadCard.test.tsx` renders a `View` with the class built from parts, then requires the card: the old markup came out without `aspectRatio` while `width` resolved.
- Not reproduced on a device. The card that grew to about three times its height in streamyfin/streamyfin#2253 fits it, but a Seerr poster rendering before the downloads page in those sessions is unknown. It does not explain the `text-[10px]`, `gap-2` and `space-x` / `space-y` classes reported dropped in release builds in #2125.

## Symptom pattern

A box that keeps its width and loses its height (or the reverse), only in a release build, only after some other screen has rendered, and cured by closing the app. Jest shows it only when the spec asks for the class first, then loads the file: `StyleSheet.flatten(node.props.style)` lacks the value.

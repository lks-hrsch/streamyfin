# A NativeWind Class Asked For Before Its File Has Run Stays Empty

**Date**: 2026-11-29
**Category**: ui
**Key files**: `node_modules/nativewind/dist/style-sheet/runtime.js` (`upsertAtomicStyle`), `components/posters/SeerrPoster.tsx`, `components/downloads/DownloadCard.tsx`, `components/downloads/DownloadCard.test.tsx`, `node_modules/expo-router/build/getRoutesCore.js`

## Detail

NativeWind 2 keeps one style store for the whole session. The Babel plugin ends every file with a `NativeWindStyleSheet.create(...)` that registers the file's classes when the module runs, while a class is looked up whenever an element renders it. `upsertAtomicStyle(className)` begins with `if (this.snapshot[className]) return this.snapshot[className];`, and for a class nothing has registered yet it caches the shared empty array under that name. When the file that does hold the class runs later, `create` calls `upsertAtomicStyle` again and gets the cached empty entry back: `this.styles[className]` is registered and never read. The class is empty for every file, until the process ends.

So a class asked for before any file holding it has been evaluated poisons all of them. A class built at runtime is such a request by construction, since no stylesheet can hold it: `SeerrPoster` built `` `aspect-[${ratio}]` ``, and `aspect-[10/15]` is also written whole in `GridSkeleton` and, in a comment that Tailwind reads like any other text, in the Seerr title page (`DownloadCard` wrote it too until its box moved to `style`). Build no class name from a variable, and size a box whose layout depends on it (a width and ratio, a thumbnail) by `style`.

An empty ratio class does not collapse the box; it lets it grow with its row. `DownloadCard`'s thumbnail was `w-14 aspect-[10/15]` around an image at `width: "100%"`, `height: "100%"`, in an `items-center` row beside the text column. With the width resolved and the ratio empty, the box has no height of its own, the image's `100%` height is resolved against the row, and the box grows with the row, whose height the text column sets: each line the text gains (the speed and ETA line once a download moves) makes the box and the card taller. The cover never sizes the box: expo-image 58 reports no image size to layout (its iOS `ImageView` never calls `setViewSize`, the only way an Expo view hands Yoga a size) and clips to its bounds, and the card reads the cover once per item id when it mounts, so a cover stored later would not reach it.

A dev build hides it. Expo Router (`sync` import mode, which this app uses) calls `validateRouteTreeExports` only when `NODE_ENV === 'development'`, and that loads every route module at startup, so every route's stylesheet is registered before anything renders. A release build evaluates a route when it is first needed, and a component imported by one (`inlineRequires` in `metro.config.js`) on first use, so a screen opened late in a session can find its class already poisoned.

## Evidence

- The mechanism, with the real `StyleSheetRuntime` in Node: a stylesheet registered first gives `aspectRatio`; a runtime request first, then the same stylesheet, gives none while `styles["aspect-[10/15]"]` is registered.
- In Jest, `components/downloads/DownloadCard.test.tsx` renders a `View` with the class built from parts, then requires the card: the old markup came out without `aspectRatio` while `width` resolved.
- A Yoga model of the card's tree (React Native 0.88's Yoga, `YGErrataAll`, five 16 pt text lines): with `w-14` resolved and the ratio empty the box is 56×196 and the card 210 tall, with the ratio 56×84 and 98. Each text line added makes the box and the card without the ratio 16 taller, while the box with the ratio stays 56×84. Jest has no layout, so this is the only evidence for the growth itself.
- Not reproduced on a device. The card that grew to about three times its height in streamyfin/streamyfin#2253 fits the direction, though the model gives about twice; a Seerr poster rendering before the downloads page in those sessions is unknown. On the Mac Catalyst app (TestFlight 0.56.0, build 5) the active download card was reported as a tall narrow column, which the model does not reach either. It does not explain the `text-[10px]`, `gap-2` and `space-x` / `space-y` classes reported dropped in release builds in #2125.

## Symptom pattern

A box sized by a width class and an aspect class keeps its width and grows with its row: a thumbnail whose image fills it in percent comes out as tall as the text beside it or taller, and gets taller as that text gains lines, only in a release build, only after some other screen has rendered, and cured by closing the app. Jest shows the empty class only when the spec asks for it first, then loads the file: `StyleSheet.flatten(node.props.style)` lacks the value; the growth itself needs layout, a device or a Yoga model.

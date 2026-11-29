#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
test_dir=$(mktemp -d "${TMPDIR:-/tmp}/streamyfin-display-criteria.XXXXXX")
trap 'rm -rf "$test_dir"' EXIT
# The protocols file is only here for HDRMode.
swiftc -module-cache-path "$test_dir/modules" \
  modules/mpv-player/ios/PlayerEngineProtocols.swift modules/mpv-player/ios/DisplayCriteriaPolicy.swift \
  tests/native/DisplayCriteriaPolicyTests.swift \
  -o "$test_dir/test"
"$test_dir/test"
# The tvOS-only code (AVDisplayCriteria, the window calls) sits behind #if os(tvOS), which the macOS
# run above never compiles, so typecheck it against the tvOS SDK when this machine has one.
if xcrun --sdk appletvos --show-sdk-path >/dev/null 2>&1; then
  xcrun --sdk appletvos swiftc -typecheck -target arm64-apple-tvos17.0 \
    -module-cache-path "$test_dir/modules-tvos" \
    modules/mpv-player/ios/PlayerEngineProtocols.swift modules/mpv-player/ios/DisplayCriteriaPolicy.swift
else
  echo "tvOS SDK not installed, skipping the tvOS typecheck"
fi

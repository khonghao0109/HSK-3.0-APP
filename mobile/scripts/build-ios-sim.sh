#!/usr/bin/env bash
# Builds the iOS app for the Simulator on this machine (Q407, Q413; M7.7d Pha B). Signed ad hoc to run locally only
# (identity "-": no certificate, no Apple account), no EAS; it cannot be installed on an iPhone.
#
#   EXPO_PUBLIC_API_BASE_URL=https://api.example.vn scripts/build-ios-sim.sh release <out-dir>
#   EXPO_PUBLIC_API_BASE_URL=http://localhost:3347 scripts/build-ios-sim.sh development <out-dir>
#   scripts/build-ios-sim.sh --verify <release|development> <file.app>   (only the plutil checks)
#
# Nothing of the environment is printed.
set -euo pipefail

NAME=build-ios-sim
# shellcheck source=build-common.sh
source "$(dirname "$0")/build-common.sh"

expected_for() {
  case "$1" in
    release) echo 'vn.hanlo.app|Hán Lộ|{"NSAllowsArbitraryLoads":false}' ;;
    development) echo 'vn.hanlo.app.dev|Hán Lộ Dev|{"NSAllowsArbitraryLoads":false,"NSAllowsLocalNetworking":true}' ;;
  esac
}

# Exits 1 (after reporting every failed check) when the .app is not the variant it should be.
verify_app() {
  local variant="$1" app="$2" failed=0 id name ats
  check_variant "$variant"
  [ -f "$app/Info.plist" ] || die "no Info.plist in $app"
  IFS='|' read -r id name ats <<< "$(expected_for "$variant")"
  # One field per line, the ATS dictionary with its keys sorted so that it compares as text.
  local fields got_id got_name got_ats got_mic got_exe
  fields="$(plutil -convert json -o - "$app/Info.plist" | node -e '
    const p = JSON.parse(require("fs").readFileSync(0, "utf8"));
    const ats = p.NSAppTransportSecurity ?? {};
    const sorted = Object.fromEntries(Object.keys(ats).sort().map((key) => [key, ats[key]]));
    console.log([p.CFBundleIdentifier ?? "", p.CFBundleDisplayName ?? "", JSON.stringify(sorted), p.NSMicrophoneUsageDescription ? "yes" : "no", p.CFBundleExecutable ?? ""].join("\n"));
  ')"
  { read -r got_id; read -r got_name; read -r got_ats; read -r got_mic; read -r got_exe; } <<< "$fields"
  [ "$got_id" = "$id" ] || { echo "FAIL bundle id: $got_id (expected $id)"; failed=1; }
  [ "$got_name" = "$name" ] || { echo "FAIL display name: $got_name (expected $name)"; failed=1; }
  [ "$got_ats" = "$ats" ] || { echo "FAIL NSAppTransportSecurity: $got_ats (expected $ats)"; failed=1; }
  [ "$got_mic" = yes ] || { echo "FAIL NSMicrophoneUsageDescription missing"; failed=1; }
  # Signed to run locally, the executable carries the Simulator's entitlements (keychain): without them SecureStore
  # fails at start, before any request (B6, 09/12/2026).
  # Counted, not `grep -q`: an early exit of grep would break otool's pipe and fail the pipeline (pipefail).
  local entitled
  entitled="$(otool -l "$app/$got_exe" 2> /dev/null | grep -c 'sectname __entitlements' || true)"
  if [ "${entitled:-0}" -eq 0 ]; then
    echo "FAIL entitlements: the executable has no __entitlements section (built unsigned?)"; failed=1
  fi

  # The variant the bundle reads (src/config.ts: extra.appVariant of the app config expo-constants embeds).
  local got_variant
  got_variant="$(grep -o '"appVariant":"[^"]*"' "$app/EXConstants.bundle/app.config" 2> /dev/null | head -1 | cut -d'"' -f4 || true)"
  [ "$got_variant" = "$variant" ] || { echo "FAIL bundle variant: ${got_variant:-none} (expected $variant)"; failed=1; }

  if [ "$failed" = 0 ]; then
    echo "verified $variant: $got_id, \"$got_name\", ATS $got_ats, microphone sentence present"
  fi
  return "$failed"
}

if [ "${1:-}" = "--verify" ]; then
  [ $# -eq 3 ] || die "usage: build-ios-sim.sh --verify <release|development> <file.app>"
  verify_app "$2" "$3"
  exit $?
fi

[ $# -eq 2 ] || die "usage: build-ios-sim.sh <release|development> <out-dir outside the repo>"
VARIANT="$1"
check_build "$VARIANT" "$2"
export APP_VARIANT="$VARIANT"
export EXPO_PUBLIC_API_BASE_URL="$URL"

remove_native_on_exit ios
prebuild ios
# CocoaPods wants a UTF-8 locale (it warns and may fail on names such as "Hán Lộ").
(cd "$MOBILE/ios" && LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 pod install)

# Release for the Simulator, signed ad hoc to run locally (TL 09/12/2026): unsigned, the app had no keychain
# entitlement and SecureStore failed at start, before any request. Derived data in a folder of its own, removed
# with the native project.
WORKSPACE="$(ls -d "$MOBILE"/ios/*.xcworkspace | head -1)"
SCHEME="$(basename "$WORKSPACE" .xcworkspace)"
DERIVED="$MOBILE/ios/build-derived"
started=$(date +%s)
xcodebuild -workspace "$WORKSPACE" -scheme "$SCHEME" -configuration Release -sdk iphonesimulator \
  -derivedDataPath "$DERIVED" CODE_SIGN_IDENTITY=- build
echo "xcodebuild: $(( $(date +%s) - started )) s"

BUILT="$(ls -d "$DERIVED"/Build/Products/Release-iphonesimulator/*.app | head -1)"
APP="$OUT/hanlo-$VARIANT.app"
rm -rf "$APP"
cp -R "$BUILT" "$APP"
ZIP="$OUT/hanlo-$VARIANT.app.zip"
rm -f "$ZIP"
ditto -c -k --keepParent "$APP" "$ZIP"
echo "app: $APP"
echo "zip: $ZIP"
echo "size: $(stat -f %z "$ZIP") bytes (zip)"
echo "sha256: $(shasum -a 256 "$ZIP" | cut -d' ' -f1) (zip)"
verify_app "$VARIANT" "$APP"

#!/usr/bin/env bash
# Builds the Android APK on this machine (Q407, Q410; M7.7d Pha A). No EAS, no upload.
#
#   EXPO_PUBLIC_API_BASE_URL=https://api.example.vn scripts/build-android.sh release <out-dir>
#   EXPO_PUBLIC_API_BASE_URL=http://192.168.1.20:3347 scripts/build-android.sh development <out-dir>
#   scripts/build-android.sh --verify <release|development> <file.apk>   (only the aapt2 checks)
#
# Both variants are signed with the debug key of Expo's project template (Q410): installable,
# not for Google Play. No keystore is created here. Nothing of the environment is printed.
set -euo pipefail

NAME=build-android
# shellcheck source=build-common.sh
source "$(dirname "$0")/build-common.sh"
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
AAPT2="$SDK/build-tools/36.0.0/aapt2"

# The permissions each variant ships with (mobile/README.md, "Build APK Android"). Anything else fails the build.
# Plus `<application id>.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`, the app's own signature permission from androidx.core.
PERMISSIONS_COMMON=(
  android.permission.ACCESS_NETWORK_STATE
  android.permission.INTERNET
  android.permission.MODIFY_AUDIO_SETTINGS
  android.permission.RECORD_AUDIO
  android.permission.CAMERA
  android.permission.POST_NOTIFICATIONS
  android.permission.RECEIVE_BOOT_COMPLETED
)

expected_for() {
  case "$1" in
    release) echo "vn.hanlo.app|Hán Lộ|false" ;;
    development) echo "vn.hanlo.app.dev|Hán Lộ Dev|true" ;;
    *) die "variant must be release or development" ;;
  esac
}

# Exits 1 (after reporting every failed check) when the APK is not the variant it should be.
verify_apk() {
  local variant="$1" apk="$2" failed=0 id label cleartext
  [ -x "$AAPT2" ] || die "aapt2 not found at $AAPT2"
  # Checked here and not only inside the command substitution below, whose exit would not stop this function.
  check_variant "$variant"
  [ -f "$apk" ] || die "no APK at $apk"
  IFS='|' read -r id label cleartext <<< "$(expected_for "$variant")"
  local badging manifest
  badging="$("$AAPT2" dump badging "$apk")"
  manifest="$("$AAPT2" dump xmltree --file AndroidManifest.xml "$apk")"

  local got_id got_label
  got_id="$(sed -n "s/^package: name='\([^']*\)'.*/\1/p" <<< "$badging")"
  got_label="$(sed -n "s/^application-label:'\(.*\)'$/\1/p" <<< "$badging")"
  [ "$got_id" = "$id" ] || { echo "FAIL application id: $got_id (expected $id)"; failed=1; }
  [ "$got_label" = "$label" ] || { echo "FAIL label: $got_label (expected $label)"; failed=1; }

  local got_permissions want_permissions
  # `uses-permission-sdk-23` counts as well: Android grants it on API 23+ like any other.
  got_permissions="$(sed -En "s/^uses-permission(-sdk-23)?: name='([^']*)'.*/\2/p" <<< "$badging" | sort -u)"
  want_permissions="$(printf '%s\n' "${PERMISSIONS_COMMON[@]}" "$id.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION" | sort -u)"
  if [ "$got_permissions" != "$want_permissions" ]; then
    echo "FAIL permissions differ from the list (< expected, > in the APK):"
    diff <(echo "$want_permissions") <(echo "$got_permissions") | grep '^[<>]' || true
    failed=1
  fi
  if grep -q 'com.google.android.gms.permission.AD_ID' <<< "$got_permissions"; then
    echo "FAIL com.google.android.gms.permission.AD_ID is requested"; failed=1
  fi

  # `android:usesCleartextTraffic` on <application>: aapt2 prints `=true` (older ones `=(type 0x12)0xffffffff`);
  # absent or false is false.
  local got_cleartext=false
  if grep -Eq 'usesCleartextTraffic\(0x010104ec\)=(true|\(type 0x12\)0xffffffff)' <<< "$manifest"; then got_cleartext=true; fi
  [ "$got_cleartext" = "$cleartext" ] || { echo "FAIL usesCleartextTraffic: $got_cleartext (expected $cleartext)"; failed=1; }
  # A network security config can allow cleartext as well; the app has none, so one appearing is a failure.
  if grep -q 'networkSecurityConfig' <<< "$manifest"; then echo "FAIL networkSecurityConfig present"; failed=1; fi

  # The variant the bundle reads (src/config.ts: extra.appVariant of the app config expo-constants embeds): it decides
  # whether http is accepted, so it must be the variant of the manifest.
  local got_variant
  got_variant="$(unzip -p "$apk" assets/app.config 2> /dev/null | grep -o '"appVariant":"[^"]*"' | head -1 | cut -d'"' -f4 || true)"
  [ "$got_variant" = "$variant" ] || { echo "FAIL bundle variant: ${got_variant:-none} (expected $variant)"; failed=1; }

  if [ "$failed" = 0 ]; then
    echo "verified $variant: $got_id, \"$got_label\", cleartext $got_cleartext, $(wc -l <<< "$got_permissions" | tr -d ' ') permissions"
  fi
  return "$failed"
}

if [ "${1:-}" = "--verify" ]; then
  [ $# -eq 3 ] || die "usage: build-android.sh --verify <release|development> <file.apk>"
  verify_apk "$2" "$3"
  exit $?
fi

[ $# -eq 2 ] || die "usage: build-android.sh <release|development> <out-dir outside the repo>"
VARIANT="$1"
check_build "$VARIANT" "$2"
export APP_VARIANT="$VARIANT"
export EXPO_PUBLIC_API_BASE_URL="$URL"

remove_native_on_exit android
prebuild android
cd "$MOBILE"

JAVA_HOME="$(/usr/libexec/java_home -v 17)"
export JAVA_HOME
export ANDROID_HOME="$SDK"
started=$(date +%s)
(cd android && ./gradlew :app:assembleRelease)
echo "gradle: $(( $(date +%s) - started )) s"

APK="$OUT/hanlo-$VARIANT.apk"
cp android/app/build/outputs/apk/release/app-release.apk "$APK"
echo "apk: $APK"
echo "size: $(stat -f %z "$APK") bytes"
echo "sha256: $(shasum -a 256 "$APK" | cut -d' ' -f1)"
verify_apk "$VARIANT" "$APK"

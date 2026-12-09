# Shared by build-android.sh and build-ios-sim.sh (M7.7d Pha B): the checks before any build, and the native folder
# removed when the script ends. Sourced, not run; the caller sets NAME, has `set -euo pipefail`, and prints nothing
# of the environment.

die() { echo "$NAME: $*" >&2; exit 2; }

MOBILE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO="$(git -C "$MOBILE" rev-parse --show-toplevel)"

check_variant() {
  case "$1" in release | development) ;; *) die "variant must be release or development" ;; esac
}

# Sets OUT to the physical output folder and creates it, or stops before anything is built: no URL, a release
# build without https (R19), or an output folder in a git working tree (this worktree, the main checkout of the
# same repository, a symlink into either, the root of any repository).
check_build() {
  local variant="$1" out="$2"
  check_variant "$variant"
  # The URL is baked into the bundle, and a release build talks HTTPS only.
  URL="${EXPO_PUBLIC_API_BASE_URL:-}"
  [ -n "$URL" ] || die "EXPO_PUBLIC_API_BASE_URL is not set"
  if [ "$variant" = release ]; then
    [[ "$URL" == https://* ]] || die "a release build needs an https EXPO_PUBLIC_API_BASE_URL"
  fi
  [ -d "$(dirname "$out")" ] || die "the parent of the output folder does not exist"
  OUT="$(cd "$(dirname "$out")" && pwd -P)/$(basename "$out")"
  case "$OUT/" in "$(cd "$REPO" && pwd -P)"/*) die "the output folder must be outside the repo" ;; esac
  # The folder itself when it exists (it may be the root of a repository), else its parent.
  if git -C "$( [ -d "$OUT" ] && echo "$OUT" || dirname "$OUT")" rev-parse --is-inside-work-tree > /dev/null 2>&1; then
    die "the output folder must be outside the repo (it is in a git working tree)"
  fi
  mkdir -p "$OUT"
}

# B1: mobile/android or mobile/ios is gone when the script ends, built or failed (a left one made R19's introspect
# read a stale native project). The path is fixed here, never taken from an argument.
NATIVE_LEFT=""
remove_native_on_exit() {
  case "$1" in android | ios) ;; *) die "no such native folder: $1" ;; esac
  NATIVE_LEFT="$MOBILE/$1"
  trap 'rm -rf "$NATIVE_LEFT"' EXIT
}

# `npx expo prebuild --platform <p> --clean --no-install`; puts package.json back if prebuild rewrote it
# (https://docs.expo.dev/workflow/prebuild/ lists that side effect), also when prebuild fails.
prebuild() {
  local saved status=0
  saved="$(mktemp)"
  cp "$MOBILE/package.json" "$saved"
  (cd "$MOBILE" && EXPO_NO_GIT_STATUS=1 npx expo prebuild --platform "$1" --clean --no-install) || status=$?
  if ! cmp -s "$MOBILE/package.json" "$saved"; then
    echo "$NAME: prebuild changed package.json; put back as it was"
    cp "$saved" "$MOBILE/package.json"
  fi
  rm -f "$saved"
  [ "$status" -eq 0 ] || exit "$status"
}

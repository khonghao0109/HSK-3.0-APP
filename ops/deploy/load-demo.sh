#!/usr/bin/env bash
# Nạp dữ liệu demo vào stack đang chạy (TN.1). Chạy lại bao nhiêu lần cũng được.
#
#   DEMO_VARS=<file biến> SEEDDATA_DIR=<seeddata> DEMO_IMAGES_DIR=<demo/images> DEMO_AUDIO_DIR=<mp3 Kokoro> bash ops/deploy/load-demo.sh
#
# Các bước chạy trong container `tools` (stage `tools` của backend/Dockerfile), không mở cổng DB ra máy.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
: "${DEMO_VARS:?}" "${SEEDDATA_DIR:?}" "${DEMO_IMAGES_DIR:?}" "${DEMO_AUDIO_DIR:?}"
[ -d "$SEEDDATA_DIR/TuVung_nguphap_baikhoa" ] || { echo "Thiếu thư mục $SEEDDATA_DIR/TuVung_nguphap_baikhoa" >&2; exit 2; }
[ -d "$DEMO_IMAGES_DIR/raw" ] || { echo "Thiếu thư mục $DEMO_IMAGES_DIR/raw" >&2; exit 2; }
for dir in kokoro-hsk1-words kokoro-mock-01-listening; do
  [ -d "$DEMO_AUDIO_DIR/$dir" ] || { echo "Thiếu thư mục $DEMO_AUDIO_DIR/$dir (runbook mục 3)" >&2; exit 2; }
done
SEEDDATA_DIR="$(cd "$SEEDDATA_DIR" && pwd)"; export SEEDDATA_DIR
DEMO_IMAGES_DIR="$(cd "$DEMO_IMAGES_DIR" && pwd)"; export DEMO_IMAGES_DIR
DEMO_AUDIO_DIR="$(cd "$DEMO_AUDIO_DIR" && pwd)"; export DEMO_AUDIO_DIR
dc() { bash "$here/compose.sh" --profile load "$@"; }

# Chỉ lượt giữ khoá mới được đặt trap xoá loader-api: lượt thua không được đụng vào API của lượt đang chạy.
lock="$DEMO_VARS.load-lock"
if ! mkdir "$lock" 2>/dev/null; then
  echo "Một lượt nạp khác đang giữ $lock (PID $(cat "$lock/pid" 2>/dev/null || echo '?')). Nếu PID đó không còn chạy thì xoá thư mục này rồi chạy lại." >&2
  exit 75
fi
trap 'rm -rf "$lock"' EXIT
echo $$ >"$lock/pid"
# Script chết mà container `tools` còn chạy. -a: `ps` thường không liệt kê container của `compose run`.
[ -z "$(dc ps -aq --status running tools)" ] || { echo "Container tools của lượt trước vẫn đang chạy." >&2; exit 75; }
trap 'dc rm -sf loader-api >/dev/null 2>&1 || true; rm -rf "$lock"' EXIT
dc up -d --wait loader-api
dc run --rm -T tools

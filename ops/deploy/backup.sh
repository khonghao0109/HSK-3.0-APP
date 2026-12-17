#!/usr/bin/env bash
# Sao lưu bản demo (TN.2): dừng phía ghi, pg_dump, tar volume MinIO, bật lại phía ghi. Runbook mục 10.
#
#   DEMO_VARS=<file biến> bash ops/deploy/backup.sh
#
# Tuỳ chọn:
#   BACKUP_DIR       nơi lưu, mặc định ~/hanlo-backup-auto
#   BACKUP_KEEP      số bản giữ lại, mặc định 7
#   BACKUP_PUSH_CMD  lệnh đẩy bản sao ra ngoài máy, nhận đường dẫn thư mục làm tham số cuối
#   HEARTBEAT_URL    địa chỉ ping khi mọi bước đều xong
# Không chép file biến: đó là bí mật, và thiếu nó thì bản sao media không đọc được.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
: "${DEMO_VARS:?Đặt DEMO_VARS=<file biến>}"
root="${BACKUP_DIR:-$HOME/hanlo-backup-auto}"
keep="${BACKUP_KEEP:-7}"
case "$keep" in '' | *[!0-9]* | 0*) echo "BACKUP_KEEP phải là số nguyên từ 1 trở lên." >&2; exit 2 ;; esac
for tool in docker sha256sum ps; do command -v "$tool" >/dev/null || { echo "Thiếu lệnh $tool." >&2; exit 2; }; done
dc() { bash "$here/compose.sh" "$@" </dev/null; }
say() { printf '%s == %s\n' "$(date '+%F %T')" "$*"; }
sql() { bash "$here/compose.sh" exec -T "$1" sh -c 'psql -X -q -v ON_ERROR_STOP=1 -At -U "$POSTGRES_USER" -d "$POSTGRES_DB"'; }
container() { local id; id="$(dc ps -aq "$1")"; [ -n "$id" ] || { echo "Không có container $1." >&2; return 1; }; echo "$id"; }

umask 077
mkdir -p "$root"
name="$(date +%Y%m%d-%H%M)"
[ ! -e "$root/$name" ] || { echo "Đã có bản $root/$name." >&2; exit 75; }

# Chung khoá với load-demo.sh: sao lưu giữa lúc nạp thì DB và media lệch nhau.
lock="$DEMO_VARS.load-lock"
# So cả tên lệnh: sau khi máy khởi động lại, PID cũ có thể thuộc tiến trình khác.
if [ "$(cat "$lock/what" 2>/dev/null)" = backup ] && ! ps -o args= -p "$(cat "$lock/pid")" 2>/dev/null | grep -q 'backup\.sh'; then
  rm -rf "$lock" # Lượt sao lưu trước bị giết hoặc máy tắt giữa chừng.
fi
mkdir "$lock" 2>/dev/null || { echo "Một lượt nạp hoặc sao lưu khác đang giữ $lock." >&2; exit 75; }

stopped=0
tmp=""
resume() {
  # --no-recreate: cron không được tự áp image hay biến mới mà người vận hành chưa áp.
  dc up -d --wait --no-recreate frontend api worker || return 1
  stopped=0
  say "Phía ghi đã bật lại, dừng $((SECONDS - stopped_at)) giây"
}
finish() {
  rc=$?
  set +e
  exec >&3 # Trap có thể chạy khi stdout còn trỏ vào file dump.
  trap '' INT TERM HUP
  # Nơi nhận log đã đóng (đứt SSH, tee chết): bỏ log, vì docker ghi vào đó sẽ chết trước khi bật lại được gì.
  [ "$rc" -eq 0 ] || say "Dọn dẹp" 2>/dev/null || exec >/dev/null 2>&1
  # Xoá bản dở trước: hỏng vì đầy đĩa thì phải có chỗ mới bật lại được.
  [ -z "$tmp" ] || rm -rf "$tmp"
  if [ "$stopped" = 1 ] && ! resume; then
    echo "KHÔNG BẬT LẠI ĐƯỢC PHÍA GHI. Chạy tay: compose.sh up -d --wait" >&2
  fi
  [ -z "$lock" ] || rm -rf "$lock"
  [ "$rc" -eq 0 ] || say "LƯỢT SAO LƯU CÓ LỖI (mã $rc)" >&2
  exit "$rc"
}
exec 3>&1
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
trap '' PIPE
echo $$ >"$lock/pid"
echo backup >"$lock/what"

loading="$(dc --profile load ps -aq --status running loader-api tools)"
[ -z "$loading" ] || { echo "Đang có lượt nạp dữ liệu." >&2; exit 75; }
rm -rf "$root"/.partial-*
tmp="$root/.partial-$name"
mkdir "$tmp"

say "Dừng phía ghi"
stopped_at=$SECONDS
stopped=1
dc stop frontend api worker

say "Sao lưu DB"
dc exec -T postgres sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' >"$tmp/hanlo.dump"
{
  echo "created $(date '+%FT%T%z')"
  for service in api frontend rag-api; do
    id="$(container "$service")"
    id="$(docker inspect --format '{{.Image}}' "$id")"
    echo "image $service $id"
  done
  # `tools` không chạy thường trực nên không có container để hỏi.
  tools="${TOOLS_IMAGE:-$(sed -n 's/^TOOLS_IMAGE=//p' "$DEMO_VARS")}"
  echo "image tools $(docker image inspect --format '{{.Id}}' "${tools:-hanlo-backend-tools:tn1}" 2>/dev/null || echo none)"
} >"$tmp/MANIFEST"
sql postgres <"$here/counts.sql" >>"$tmp/MANIFEST"
# Chat AI tắt thì bảng này rỗng và không có gì để giữ.
has_ai="$(echo 'SELECT EXISTS (SELECT 1 FROM rag_document)' | sql ai-postgres)"
if [ "$has_ai" = t ]; then
  dc exec -T ai-postgres sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' >"$tmp/ai.dump"
fi

say "Sao lưu media"
minio="$(container minio)"
image="$(docker inspect --format '{{.Image}}' "$(container postgres)")"
dc stop minio
docker run --rm --network none --volumes-from "$minio:ro" "$image" tar -C /data -cf - . >"$tmp/minio-data.tar" </dev/null

(cd "$tmp" && sha256sum -- *.dump minio-data.tar) | sed 's/^/sha256 /' >>"$tmp/MANIFEST"
mv "$tmp" "$root/$name"
tmp=""
say "Xong bản $root/$name ($(du -sh "$root/$name" | cut -f1))"

# Tên có ngày nên thứ tự chữ cũng là thứ tự thời gian.
(cd "$root" && ls -d [0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9]) | sort -r | tail -n "+$((keep + 1))" |
  while read -r old; do rm -rf "${root:?}/$old"; say "Xoá bản cũ $old"; done

resume
# Đẩy có thể lâu; nhả khoá để watch.sh kiểm lại bình thường.
rm -rf "$lock"
lock=""

if [ -n "${BACKUP_PUSH_CMD:-}" ]; then
  say "Đẩy ra ngoài máy"
  sh -c "$BACKUP_PUSH_CMD \"\$1\"" push "$root/$name"
else
  echo "CẢNH BÁO: chưa đặt BACKUP_PUSH_CMD, bản sao chỉ nằm trên máy này." >&2
fi
[ -z "${HEARTBEAT_URL:-}" ] || curl -fsS -m 10 -o /dev/null "$HEARTBEAT_URL" || echo "Không gửi được heartbeat." >&2

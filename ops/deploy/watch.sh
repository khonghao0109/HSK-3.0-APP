#!/usr/bin/env bash
# Kiểm bản demo, cho cron mỗi 5 phút (TN.3). Runbook mục 11. Thoát 0 khi OK, 1 khi có lỗi.
#
#   DEMO_VARS=<file biến> bash ops/deploy/watch.sh
#
# Tuỳ chọn:
#   WATCH_DIR       nơi ghi watch.log và trạng thái, mặc định ~/hanlo-watch
#   BACKUP_DIR      như backup.sh
#   PUBLIC_URL      https://<tên miền>, kiểm thêm đường từ Internet vào
#   ALERT_CMD       lệnh gọi khi đổi OK <-> LỖI, nhận nội dung làm tham số cuối
#   HEARTBEAT_URL   địa chỉ ping mỗi lượt OK
#   MIN_DISK_PCT, MIN_RAM_MB, MAX_BACKUP_HOURS   ngưỡng, mặc định 15, 1024, 26
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
: "${DEMO_VARS:?Đặt DEMO_VARS=<file biến>}"
dir="${WATCH_DIR:-$HOME/hanlo-watch}"
backups="${BACKUP_DIR:-$HOME/hanlo-backup-auto}"
mkdir -p "$dir" || exit 2
var() { sed -n "s/^$1=//p" "$DEMO_VARS"; }
# dockerd treo thì lệnh docker chờ mãi và không có cảnh báo nào. macOS không có sẵn `timeout`.
limit() { if command -v timeout >/dev/null; then timeout 60 "$@"; else "$@"; fi; }
dc() { limit bash "$here/compose.sh" "$@" </dev/null 2>/dev/null; }
# Trên Mac, Docker nằm trong máy ảo: hỏi đĩa và RAM của máy ảo qua một container.
on_host() { if [ "$(uname)" = Linux ]; then "$@"; else dc exec -T postgres "$@"; fi; }
fetch() { curl -fsS -m 10 -o /dev/null "$1" 2>/dev/null; }
problems=""
bad() { problems="$problems${problems:+; }$*"; }
log() { echo "$(date '+%FT%T%z') $*" >>"$dir/watch.log"; }

# backup.sh dừng phía ghi vài chục giây. Quá 30 phút là treo: không bỏ qua nữa.
backing_up() {
  local lock="$DEMO_VARS.load-lock"
  [ "$(cat "$lock/what" 2>/dev/null)" = backup ] && ps -o args= -p "$(cat "$lock/pid")" 2>/dev/null | grep -q 'backup\.sh' &&
    [ -n "$(find "$lock/what" -mmin -30)" ]
}
skip() { log "BỎ QUA đang sao lưu"; exit 0; }
backing_up && skip

services="postgres ai-postgres minio clamav mailpit mail-bridge api worker frontend rag-api"
if ps="$(dc --profile tunnel ps -a --format '{{.Service}} {{.State}} {{.Health}}')"; then
  # Tunnel chỉ có khi đã bật ở Pha 2.
  ! grep -q '^cloudflared ' <<<"$ps" && [ -z "${PUBLIC_URL:-}" ] || services="$services cloudflared"
  for service in $services; do
    grep -qx "$service running healthy" <<<"$ps" || bad "$service $(sed -n "s/^$service //p" <<<"$ps" | grep . || echo 'không có container')"
  done
else
  bad "docker không trả lời"
fi

port="${DEMO_FRONTEND_PORT:-$(var DEMO_FRONTEND_PORT)}"
fetch "http://127.0.0.1:${port:-3400}/privacy" || bad "web không trả lời"
# Web không chuyển tiếp /api/v1/health ra ngoài, nên gọi từ trong container frontend.
dc exec -T frontend node -e 'fetch("http://api:3000/api/v1/health",{signal:AbortSignal.timeout(10000)}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))' ||
  bad "web không gọi được api"
[ -z "${PUBLIC_URL:-}" ] || fetch "${PUBLIC_URL%/}/privacy" || bad "địa chỉ công khai không trả lời"

disk="$(on_host df -P / | awk 'NR==2 { sub("%", "", $5); print 100 - $5 }')"
[ "${disk:-0}" -ge "${MIN_DISK_PCT:-15}" ] || bad "đĩa còn ${disk:-?}%"
ram="$(on_host cat /proc/meminfo | awk '/^MemAvailable:/ { print int($2 / 1024) }')"
[ "${ram:-0}" -ge "${MIN_RAM_MB:-1024}" ] || bad "RAM còn ${ram:-?} MB"
hours="${MAX_BACKUP_HOURS:-26}"
[ -n "$(find "$backups" -mindepth 1 -maxdepth 1 -name '[0-9]*-[0-9]*' -mmin "-$((hours * 60))" 2>/dev/null)" ] ||
  bad "không có bản sao lưu nào trong $hours giờ"

# Sao lưu có thể vừa bắt đầu giữa lúc kiểm.
[ -n "$problems" ] && backing_up && skip

if [ -z "$problems" ]; then now=OK; else now=LỖI; fi
line="$now disk=${disk:-?}% ram=${ram:-?}MB${problems:+ $problems}"
log "$line"

# Chỉ báo khi đổi trạng thái. Gửi hỏng thì giữ trạng thái cũ để lượt sau gửi lại.
if [ "$now" != "$(cat "$dir/state" 2>/dev/null || echo OK)" ]; then
  if [ -z "${ALERT_CMD:-}" ] || sh -c "$ALERT_CMD \"\$1\"" alert "Hanlo demo: $line"; then
    echo "$now" >"$dir/state"
  else
    log "KHÔNG GỬI ĐƯỢC CẢNH BÁO"
  fi
fi

[ "$now" = OK ] || exit 1
[ -z "${HEARTBEAT_URL:-}" ] || fetch "$HEARTBEAT_URL" || log "KHÔNG GỬI ĐƯỢC HEARTBEAT"

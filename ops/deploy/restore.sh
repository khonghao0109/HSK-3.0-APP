#!/usr/bin/env bash
# Khôi phục một bản của backup.sh vào một compose project TRỐNG (TN.2). Runbook mục 10.
#
#   DEMO_VARS=<file biến của bản sao> bash ops/deploy/restore.sh <thư mục bản sao> <project đích>
#
# File biến phải giữ nguyên AUTH_PASSWORD_PEPPER và MINIO_KMS_SECRET_KEY của lúc sao lưu. Project khác đang chiếm
# cổng thì tắt nó trước, hoặc đặt DEMO_FRONTEND_PORT và DEMO_MAILPIT_PORT.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
: "${DEMO_VARS:?Đặt DEMO_VARS=<file biến>}"
[ "$#" -eq 2 ] || { echo "Cách dùng: restore.sh <thư mục bản sao> <project đích>" >&2; exit 2; }
from="$(cd "$1" && pwd)"
project="$2"
[[ "$project" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || { echo "Tên project không hợp lệ: $project" >&2; exit 2; }
export COMPOSE_PROJECT_NAME="$project"
dc() { bash "$here/compose.sh" "$@"; }
say() { printf '%s == %s\n' "+${SECONDS}s" "$*"; }
load_dump() { dc exec -T "$1" sh -c 'pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <"$from/$2"; }

# Không bao giờ ghi lên dữ liệu có sẵn: project đích phải chưa có container lẫn volume.
for kind in "container ls -a" "volume ls"; do
  # shellcheck disable=SC2086 # tách thành hai từ là cố ý
  used="$(docker $kind -q --filter "label=com.docker.compose.project=$project")"
  [ -z "$used" ] || { echo "Project $project đã có dữ liệu, không khôi phục lên đó." >&2; exit 2; }
done

say "Kiểm sha256"
sums="$(sed -n 's/^sha256 //p' "$from/MANIFEST")"
for file in hanlo.dump minio-data.tar $(cd "$from" && ls *.dump); do
  grep -q "  $file\$" <<<"$sums" || { echo "MANIFEST thiếu sha256 của $file." >&2; exit 1; }
done
(cd "$from" && sha256sum -c -) <<<"$sums"

trap 'echo "KHÔI PHỤC HỎNG. Xoá project đích rồi làm lại: COMPOSE_PROJECT_NAME=$project compose.sh down -v" >&2' ERR
say "Khôi phục DB"
dc up -d --wait postgres </dev/null
load_dump postgres hanlo.dump
# So trước khi bật api và worker: hai dịch vụ này ghi thêm dòng.
dc exec -T postgres sh -c 'psql -X -q -v ON_ERROR_STOP=1 -At -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <"$here/counts.sql" |
  diff <(grep '^count ' "$from/MANIFEST") -
say "Số đếm trùng ($(grep -c '^count ' "$from/MANIFEST") bảng)"
if [ -e "$from/ai.dump" ]; then
  dc up -d --wait ai-postgres </dev/null
  load_dump ai-postgres ai.dump
fi

say "Khôi phục media"
dc create minio </dev/null
image="$(docker inspect --format '{{.Image}}' "$(dc ps -aq postgres)")"
docker run --rm -i --network none --volumes-from "$(dc ps -aq minio)" "$image" tar -C /data -xpf - <"$from/minio-data.tar"

say "Bật cả stack"
dc up -d --wait </dev/null
say "Khôi phục xong vào $project. Chạy smoke: DEMO_VARS=<file biến> COMPOSE_PROJECT_NAME=$project bash ops/deploy/smoke.sh"

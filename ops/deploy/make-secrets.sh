#!/usr/bin/env bash
# Sinh file biến của bản demo (TN.1). Không in giá trị nào, không ghi đè file có sẵn.
#
#   bash ops/deploy/make-secrets.sh ~/hanlo-secrets/demo.vars      # kiểm local
#   PUBLIC_ORIGIN=https://<tên miền> DEMO_DB=hanlo_demo DEMO_AI_DB=hanlo_rag \
#     bash ops/deploy/make-secrets.sh ~/hanlo-secrets/demo.vars      # trên VM
set -euo pipefail

out="${1:?Cách dùng: make-secrets.sh <đường dẫn file, ngoài repo>}"
case "$(basename "$out")" in .env*) echo "Tên file không được bắt đầu bằng .env." >&2; exit 2 ;; esac
[ ! -e "$out" ] || { echo "File đã có: $out. Ghi đè sẽ làm mất mật khẩu và media đã lưu." >&2; exit 2; }

umask 077
mkdir -p "$(dirname "$out")"
dir="$(cd "$(dirname "$out")" && pwd -P)"
if git -C "$dir" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "Đường dẫn nằm trong một repo git: $dir" >&2
  exit 2
fi

hex() { openssl rand -hex "${1:-32}"; }
public="${PUBLIC_ORIGIN:-https://127.0.0.1:3400}"
case "$public" in https://*) ;; *) echo "PUBLIC_ORIGIN phải là https://…" >&2; exit 2 ;; esac
app="${PUBLIC_ORIGIN:-http://127.0.0.1:3400}"

cat >"$out" <<VARS
PUBLIC_HTTPS_ORIGIN=$public
APP_ORIGIN=$app
MAIL_FROM=noreply@hanlo.demo
POSTGRES_DB=${DEMO_DB:-hsk_deploy_verify}
POSTGRES_PASSWORD=$(hex)
AI_POSTGRES_DB=${DEMO_AI_DB:-hsk_rag_verify}
AI_POSTGRES_PASSWORD=$(hex)
JWT_SECRETS={"v1":"$(hex)"}
JWT_ACTIVE_KID=v1
AUTH_PASSWORD_PEPPER=$(hex)
MEDIA_SIGNING_SECRET=$(hex)
MEDIA_METRICS_BEARER_TOKEN=$(hex)
AI_RAG_SHARED_SECRET=$(hex)
MINIO_ROOT_USER=root-$(hex 6)
MINIO_ROOT_PASSWORD=$(hex)
MINIO_APP_USER=app-$(hex 6)
MINIO_APP_PASSWORD=$(hex 20)
MINIO_KMS_SECRET_KEY=hanlo-media:$(openssl rand -base64 32)
DEMO_ADMIN_EMAIL=admin@hanlo.demo
DEMO_ADMIN_PASSWORD=Hl-$(hex 12)
DEMO_LEARNER_PASSWORD=Hl-$(hex 12)
VARS
chmod 600 "$out"
echo "Đã sinh $(grep -c = "$out") biến vào $out (quyền 600)."

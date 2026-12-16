#!/usr/bin/env bash
# Gọi docker compose của bản demo với file biến: DEMO_VARS=<file> bash ops/deploy/compose.sh <lệnh compose>
set -euo pipefail
: "${DEMO_VARS:?Đặt DEMO_VARS=<file sinh bởi make-secrets.sh>}"
# `convert` là tên khác của `config`.
for arg in "$@"; do
  case "$arg" in config | convert) echo "Không dùng '$arg': lệnh in mọi bí mật." >&2; exit 2 ;; esac
done
exec docker compose --env-file "$DEMO_VARS" -f "$(dirname "${BASH_SOURCE[0]}")/compose.demo.yml" "$@"

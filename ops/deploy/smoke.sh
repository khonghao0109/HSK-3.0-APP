#!/usr/bin/env bash
# Smoke bản demo đang chạy (TN.1): DEMO_VARS=<file biến> bash ops/deploy/smoke.sh
# Mỗi lượt tạo một học viên smoke-<giờ>@example.test. Cần curl và python3. Không in bí mật.
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
tmp="$(mktemp -d)"; chmod 700 "$tmp"; trap 'rm -rf "$tmp"' EXIT
failed=0

var() { sed -n "s/^$1=//p" "${DEMO_VARS:?}"; }
# Như compose: biến của shell thắng file biến.
port="${DEMO_FRONTEND_PORT:-$(var DEMO_FRONTEND_PORT)}"; base="http://127.0.0.1:${port:-3400}"
port="${DEMO_MAILPIT_PORT:-$(var DEMO_MAILPIT_PORT)}"; mail="http://127.0.0.1:${port:-8125}"
origin="$(var APP_ORIGIN)"
check() { # <tên> <lệnh…>
  local name="$1"; shift
  if "$@" >/dev/null 2>"$tmp/err"; then echo "ĐẠT   $name"; else echo "HỎNG  $name $(head -c 200 "$tmp/err")"; failed=$((failed + 1)); fi
}
# Cookie phiên có cờ Secure: curl từ 7.79 coi 127.0.0.1 là an toàn nên vẫn gửi qua http.
get() { curl -fsS --max-time 30 -b "$tmp/$1.jar" -c "$tmp/$1.jar" "$base$2" -o "$tmp/body"; }
# Thân JSON đi qua stdin để mật khẩu không hiện trong danh sách tiến trình.
post() { curl -fsS --max-time 30 -b "$tmp/$1.jar" -c "$tmp/$1.jar" -H "origin: $origin" -H 'content-type: application/json' --data-binary @- "$base$2" -o "$tmp/body"; }
body_has() { grep -q -- "$1" "$tmp/body"; }
first() { grep -oE -- "$1" "$tmp/body" | head -1 | grep -oE '[0-9]+' | head -1; }

for service in postgres ai-postgres minio clamav mailpit mail-bridge api worker frontend rag-api; do
  healthy() { [ "$(docker inspect --format '{{.State.Health.Status}}' "$(bash "$here/compose.sh" ps -q "$service")")" = healthy ]; }
  check "health $service" healthy
done
rag_health() { bash "$here/compose.sh" exec -T rag-api node -e 'fetch("http://127.0.0.1:3300/health").then(r=>r.json()).then(b=>process.exit(b.status==="ok"?0:1))'; }
check "rag-api trả /health (chat tắt, Q393)" rag_health

admin_login() { printf '{"email":"%s","password":"%s"}' "$(var DEMO_ADMIN_EMAIL)" "$(var DEMO_ADMIN_PASSWORD)" | post admin /api/session/login; }
check "admin đăng nhập" admin_login
dashboard() { get admin /admin && body_has 'Tổng quan' && body_has 'dash-kpi'; }
check "admin mở Tổng quan" dashboard

email="smoke-$(date +%s)@example.test"
password="Sm-$(openssl rand -hex 12)"
register() { printf '{"email":"%s","password":"%s"}' "$email" "$password" | post learner /api/learner/session/register; }
check "học viên đăng ký" register
mail_arrived() {
  local i
  for i in $(seq 1 30); do
    curl -fsS "$mail/api/v1/search?query=to:$email" | python3 -c 'import json,sys; sys.exit(0 if json.load(sys.stdin)["messages_count"]>0 else 1)' && return 0
    sleep 2
  done
  return 1
}
check "email xác thực vào mailpit" mail_arrived
onboard() {
  printf '{"learningPurpose":"hsk_exam","targetBand":1,"dailyMinutes":15,"reminderEnabled":false,"reminderTime":null,"startDate":"%s"}' "$(date +%F)" \
    | post learner /api/learner/onboarding/complete
}
check "hoàn tất chọn mục tiêu HSK 1" onboard

lesson() { get learner /learn/path && id="$(first '/learn/lessons/[0-9]+')" && [ -n "$id" ] && get learner "/learn/lessons/$id" && body_has '<h1'; }
check "mở một bài" lesson
dictionary() { get learner '/api/learner/dictionary?q=%E8%B0%A2%E8%B0%A2' && word="$(python3 -c 'import json,sys; print(next(w["id"] for w in json.load(open(sys.argv[1]))["data"] if w["hanzi"]=="谢谢"))' "$tmp/body")"; }
check "tra từ điển 谢谢" dictionary
audio() {
  [ -n "${word:-}" ] && get learner "/learn/dictionary/$word" && media="$(first 'mediaId[^0-9]{1,6}[0-9]+')" && [ -n "$media" ] &&
    get learner "/api/learner/media/$media/access" &&
    src="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["data"]["src"])' "$tmp/body")" &&
    [ "$(curl -fsS --max-time 30 -b "$tmp/learner.jar" "$base$src" -o "$tmp/audio" -w '%{content_type}')" = audio/mpeg ] && [ -s "$tmp/audio" ]
}
check "phát audio của từ (MinIO -> api -> web)" audio
exam() { get learner /learn/exam && id="$(first '/learn/exam/[0-9]+')" && [ -n "$id" ] && get learner "/learn/exam/$id" && body_has 'Bắt đầu thi'; }
check "mở đề thi" exam

[ "$failed" -eq 0 ] || { echo "SMOKE HỎNG: $failed mục"; exit 1; }
echo "SMOKE ĐẠT"

#!/usr/bin/env bash
# Chạy trong container `tools` (gọi qua load-demo.sh). Mọi bước đều chạy lại được.
# Nội dung do `content:load:demo` của backend nạp; ở đây chỉ có từ điển, nét chữ, tài khoản, blueprint và bước kiểm.
set -euo pipefail
cd /repo/backend
# Hai lượt song song sẽ ghi đè sổ của nhau. Khoá nằm cùng chỗ với sổ, tự nhả khi tiến trình chết.
exec 9>/state/lock
flock -n 9 || { echo 'Một lượt nạp khác đang chạy.' >&2; exit 75; }
helper() { node /deploy/load-helpers.cjs "$@"; }
say() { printf '%s == %s\n' "$(date +%T)" "$*"; }

say "Từ điển và chữ Hán"
# Chỉ seed khi từ điển chưa đủ (mã 3), để lượt chạy lại không ghi lại 120 nghìn từ. Mã khác là lỗi lạ: dừng.
rc=0
helper assert-dictionary || rc=$?
case "$rc" in
  0) ;;
  3)
    npm run -s seed:dictionary >/state/dictionary.log 2>&1
    helper assert-dictionary || { echo 'Seed từ điển hỏng, xem /state/dictionary.log' >&2; exit 1; }
    ;;
  *) echo 'Không kiểm được từ điển (lỗi ở trên), dừng.' >&2; exit "$rc" ;;
esac
npm run -s dictionary:import:strokes -- --manifest content/hanzi/makemeahanzi/graphics-hsk1-9/manifest.json

say "Tài khoản demo"
helper accounts
ADMIN_TOKEN="$(helper token)"; export ADMIN_TOKEN
trap 'helper logout >/dev/null 2>&1 || true' EXIT

# Gồm cả 18 đề mẫu HSK 3.0 cấp 1–3 kèm mp3 phần Nghe từ seeddata: PO 17/12/2026 chấp nhận cho bản demo (Q536).
# Lệnh thoát 1 cả khi có bước lỗi lẫn khi chỉ còn bỏ sót; `set -e` dừng ở cả hai. Chạy lại thì đi tiếp theo sổ;
# riêng bước `incomplete` có thể không tự hết (runbook mục 3).
load() {
  say "content:load:demo --only $1"
  npm run content:load:demo -- --seeddata-root /seeddata --images-root /images --kokoro-root /kokoro --work-dir /state/content --only "$1"
}
load textbook,meanings,hsk1-topic,exams,dictionary-extras

say "Blueprint sinh đề"
npm run -s content:import:blueprint -- --file content/hsk1/exam/blueprint-hsk1.json \
  --exam content/hsk1/exam/mock-01.json --ledger /state/content/exam-ledger.json

say "Kiểm phát hành"
npm run -s content:archive:placeholders -- --levels HSK2,HSK3,HSK4,HSK5,HSK6,HSK7_9
npm run -s content:check:release

# Sau cùng vì bị giới hạn 5 file/phút/admin, mất nhiều giờ. Tới đây bản demo đã dùng được, chỉ thiếu tiếng.
load kokoro-audio
load key-text-audio,textbook-audio
say "Xong"

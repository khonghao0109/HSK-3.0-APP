#!/usr/bin/env bash
# Tự kiểm backup.sh, restore.sh, watch.sh với `docker` và `curl` giả: bash ops/deploy/selfcheck.sh
# Không cần Docker, không mạng, chỉ ghi trong thư mục tạm.
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
t="$(mktemp -d)"; trap 'rm -rf "$t"' EXIT
unset COMPOSE_PROJECT_NAME TOOLS_IMAGE DEMO_FRONTEND_PORT BACKUP_PUSH_CMD ALERT_CMD HEARTBEAT_URL PUBLIC_URL
export FAKE="$t/fake" DEMO_VARS="$t/vars" BACKUP_DIR="$t/backup" WATCH_DIR="$t/watch" PATH="$t/bin:$PATH" MIN_DISK_PCT=0 MIN_RAM_MB=0
mkdir "$t/bin" "$FAKE"; : >"$DEMO_VARS"

cat >"$t/bin/docker" <<'FAKE_DOCKER'
#!/usr/bin/env bash
echo "$*" >>"$FAKE/calls"
echo "${COMPOSE_PROJECT_NAME:-}" >>"$FAKE/projects"
fail="$(cat "$FAKE/fail" 2>/dev/null)"
[ -z "$fail" ] || [[ "$*" != *$fail* ]] || exit 1
case "$*" in
  *pg_dump*) [ ! -e "$FAKE/slow" ] || sleep 2; echo dump ;;
  *psql*) if grep -q rag_document; then cat "$FAKE/ai" 2>/dev/null || echo f; else echo "count User $(cat "$FAKE/users" 2>/dev/null || echo 3)"; fi ;;
  'container ls'*label=*) cat "$FAKE/used-container" 2>/dev/null || true ;;
  'volume ls'*label=*) cat "$FAKE/used-volume" 2>/dev/null || true ;;
  *' up -d'*) echo Healthy || exit 1; touch "$FAKE/up-ok" ;; # Như docker thật: không ghi được log thì chết.
  *'--status running'*) cat "$FAKE/loading" 2>/dev/null || true ;;
  *'tunnel ps'*) for s in postgres ai-postgres minio clamav mailpit mail-bridge api worker frontend rag-api; do
      if [ "$s" = "$(cat "$FAKE/down" 2>/dev/null)" ]; then echo "$s exited "; else echo "$s running healthy"; fi
    done ;;
  *'ps -aq'*) echo c1 ;;
  *'tar -C /data -cf'*) echo media ;;
  *pg_restore* | *'tar -C /data -xpf'*) cat >/dev/null ;;
  *'df -P'*) printf 'h\n/ 1 1 1 40%% /\n' ;;
  *meminfo*) echo 'MemAvailable: 9000000 kB' ;;
  *inspect*) echo sha256:abc ;;
esac
FAKE_DOCKER
printf '#!/usr/bin/env bash\necho "$*" >>"$FAKE/curl"\n[ ! -e "$FAKE/curl-fail" ]\n' >"$t/bin/curl"
printf '#!/usr/bin/env bash\n[ ! -e "$FAKE/hang" ] || exit 124\nshift; exec "$@"\n' >"$t/bin/timeout"
chmod +x "$t"/bin/*

failed=0
check() { # <tên> <lệnh…>
  local name="$1"; shift
  if "$@"; then echo "ĐẠT   $name"; else echo "HỎNG  $name"; failed=$((failed + 1)); fi
}
reset() { rm -rf "$BACKUP_DIR" "$WATCH_DIR" "$FAKE" "$DEMO_VARS.load-lock" "$t/pushed" "$t/alerts"; mkdir -p "$FAKE" "$BACKUP_DIR"; }
run() { bash "$here/$1.sh" "${@:2}" >"$t/out" 2>&1; rc=$?; }
called() { grep -q -- "$1" "$FAKE/calls" 2>/dev/null; }
# Lệnh compose cuối cùng là bật lại phía ghi.
resumed() { grep ^compose "$FAKE/calls" | tail -1 | grep -q 'up -d --wait --no-recreate frontend api worker'; }
copies() { (cd "$BACKUP_DIR" && ls -A | tr '\n' ' '); }
hold_lock() { # <pid>: khoá của một lượt sao lưu
  mkdir "$DEMO_VARS.load-lock"; echo backup >"$DEMO_VARS.load-lock/what"; echo "$1" >"$DEMO_VARS.load-lock/pid"
}
(exec -a backup.sh sleep 300) >/dev/null 2>&1 & live=$!
trap 'kill $live; wait $live 2>/dev/null; rm -rf "$t"' EXIT
unlocked() { [ ! -e "$DEMO_VARS.load-lock" ]; }

reset
for old in 20200101-0330 20200102-0330 20200103-0330; do mkdir "$BACKUP_DIR/$old"; done
BACKUP_KEEP=2 BACKUP_PUSH_CMD="echo >>$t/pushed" HEARTBEAT_URL=http://hb run backup
new="$(basename "$(ls -d "$BACKUP_DIR"/2[1-9]* "$BACKUP_DIR"/202[1-9]* 2>/dev/null | tail -1)")"
good="$t/good"; cp -R "$BACKUP_DIR/$new" "$good"
check "sao lưu thoát 0, đã nhả khoá" eval '[ $rc = 0 ] && unlocked'
check "giữ đúng 2 bản mới nhất" [ "$(copies)" = "20200103-0330 $new " ]
check "manifest có sha256, số đếm, bốn image" eval '[ "$(grep -cE "^(sha256 .*(hanlo.dump|minio-data.tar)|count User 3|image (api|frontend|rag-api|tools) sha256:abc)$" "$good/MANIFEST")" = 7 ]'
check "chỉ chủ máy đọc được bản sao" eval '[ -z "$(find "$BACKUP_DIR/$new" -perm +077 2>/dev/null || find "$BACKUP_DIR/$new" -perm /077)" ]'
check "dừng ba dịch vụ ghi, dump DB, dừng minio, tar, rồi bật lại" eval 'resumed && grep -oE "stop frontend api worker|pg_dump|stop minio|tar -C" "$FAKE/calls" | tr "\n" , | grep -qx "stop frontend api worker,pg_dump,stop minio,tar -C,"'
check "lệnh đẩy nhận đường dẫn bản mới, có heartbeat" eval 'grep -q "$BACKUP_DIR/$new" "$t/pushed" && grep -q http://hb "$FAKE/curl"'
check "không có ai.dump khi chat chưa có dữ liệu" [ ! -e "$good/ai.dump" ]

for step in 'stop frontend' pg_dump psql 'stop minio' 'tar -C'; do
  reset; mkdir "$BACKUP_DIR/20200103-0330"; echo "$step" >"$FAKE/fail"
  BACKUP_KEEP=1 HEARTBEAT_URL=http://hb run backup
  check "hỏng ở '$step': bản cũ còn, không có bản mới, đã bật lại phía ghi" \
    eval '[ $rc != 0 ] && [ "$(copies)" = "20200103-0330 " ] && resumed && unlocked && grep -q "Phía ghi đã bật lại" "$t/out" && [ ! -e "$FAKE/curl" ]'
done

reset; touch "$FAKE/slow"
bash "$here/backup.sh" >"$t/out" 2>&1 & pid=$!
until called pg_dump || ! kill -0 "$pid" 2>/dev/null; do sleep 0.1; done
kill -TERM "$pid"; wait "$pid"; rc=$?
check "bị SIGTERM giữa pg_dump: vẫn bật lại phía ghi và dọn bản dở" eval '[ $rc = 143 ] && resumed && unlocked && [ -z "$(copies)" ]'

reset; touch "$FAKE/slow"; bash "$here/backup.sh" 2>&1 | head -1 >/dev/null
check "nơi nhận log đóng giữa chừng: vẫn bật lại phía ghi và dọn bản dở" eval 'resumed && [ -e "$FAKE/up-ok" ] && unlocked && [ -z "$(copies)" ]'

reset; BACKUP_PUSH_CMD="[ ! -e $DEMO_VARS.load-lock ] && grep -q 'up -d' $FAKE/calls && echo" run backup
check "lúc đẩy: phía ghi đã lên và đã nhả khoá" [ "$rc" = 0 ]
reset; BACKUP_PUSH_CMD=false HEARTBEAT_URL=http://hb run backup
check "đẩy hỏng: thoát khác 0, bản tại chỗ còn, không heartbeat" eval '[ $rc != 0 ] && [ -n "$(copies)" ] && [ ! -e "$FAKE/curl" ]'

reset; echo c9 >"$FAKE/loading"; run backup
check "đang nạp dữ liệu: không dừng gì" eval '[ $rc = 75 ] && ! called " stop " && unlocked'
reset; mkdir "$DEMO_VARS.load-lock"; run backup
check "khoá của lượt nạp: từ chối và không xoá khoá" eval '[ $rc = 75 ] && ! unlocked'
reset; hold_lock "$live"; run backup
check "lượt sao lưu khác đang chạy: từ chối và không xoá khoá" eval '[ $rc = 75 ] && ! unlocked'
reset; hold_lock $$; run backup
check "khoá của lượt sao lưu đã chết, PID thuộc tiến trình khác: tự gỡ" [ "$rc" = 0 ]
reset; BACKUP_KEEP=0 run backup
check "BACKUP_KEEP=0 bị từ chối" [ "$rc" = 2 ]

reset; echo t >"$FAKE/ai"; run backup
check "có dữ liệu chat thì có ai.dump trong manifest" eval 'grep -q " ai.dump$" "$BACKUP_DIR"/*/MANIFEST'
run restore "$BACKUP_DIR"/2* other
check "khôi phục cả ai.dump" eval '[ $rc = 0 ] && called "ai-postgres sh -c pg_restore"'

reset; run restore "$good" other
check "khôi phục bản tốt" eval '[ $rc = 0 ] && tail -1 "$FAKE/calls" | grep -q "up -d --wait$" && [ "$(sort -u "$FAKE/projects")" = other ]'
for kind in container volume; do
  reset; echo v1 >"$FAKE/used-$kind"; run restore "$good" other
  check "project đích đã có $kind: từ chối" eval '[ $rc = 2 ] && ! called ^compose'
done
reset; echo 4 >"$FAKE/users"; run restore "$good" other
check "số đếm lệch: dừng trước khi khôi phục media" eval '[ $rc != 0 ] && called pg_restore && ! called xpf'
cp -R "$good" "$t/bad"; echo x >>"$t/bad/minio-data.tar"
reset; run restore "$t/bad" other
check "sha256 sai: dừng trước khi đụng Docker" eval '[ $rc != 0 ] && ! called ^compose'
cp -R "$good" "$t/cut"; sed -i.bak '/minio-data/d' "$t/cut/MANIFEST"
reset; run restore "$t/cut" other
check "manifest thiếu file: từ chối" eval '[ $rc != 0 ] && ! called ^compose'

alerts() { cat "$t/alerts" 2>/dev/null | wc -l | tr -d ' '; }
reset; mkdir "$BACKUP_DIR/20200103-0330"; export ALERT_CMD="echo >>$t/alerts"
HEARTBEAT_URL=http://hb run watch
check "mọi thứ tốt: OK, không cảnh báo, có heartbeat" eval '[ $rc = 0 ] && [ "$(alerts)" = 0 ] && grep -q http://hb "$FAKE/curl"'
rm "$FAKE/curl"; echo api >"$FAKE/down"; HEARTBEAT_URL=http://hb run watch; run watch
check "api dừng hai lượt liền: đúng một cảnh báo, không heartbeat" eval '[ $rc = 1 ] && [ "$(alerts)" = 1 ] && grep -q "LỖI.*api exited" "$t/alerts" && ! grep -q http://hb "$FAKE/curl"'
rm "$FAKE/down"; run watch; run watch
check "hồi phục: đúng một tin báo" eval '[ $rc = 0 ] && [ "$(alerts)" = 2 ] && tail -1 "$t/alerts" | grep -q OK'
check "log có một dòng mỗi lượt" eval '[ "$(wc -l <"$WATCH_DIR/watch.log" | tr -d " ")" = 5 ]'
echo api >"$FAKE/down"; hold_lock "$live"; run watch
check "đang sao lưu: bỏ qua" eval '[ $rc = 0 ] && [ "$(alerts)" = 2 ]'
touch -t 202001010000 "$DEMO_VARS.load-lock/what"; run watch
check "sao lưu treo quá 30 phút: báo lỗi" eval '[ $rc = 1 ] && [ "$(alerts)" = 3 ]'
reset; touch "$FAKE/curl-fail"; ALERT_CMD=false run watch; run watch
check "cảnh báo gửi hỏng: lượt sau gửi lại" [ "$(alerts)" = 1 ]
reset; mkdir "$BACKUP_DIR/20200103-0330"; touch -t 202001030330 "$BACKUP_DIR/20200103-0330"; run watch
check "bản sao lưu quá 26 giờ: báo lỗi" eval 'grep -q "không có bản sao lưu" "$t/alerts"'
reset; mkdir "$BACKUP_DIR/20200103-0330"; MIN_DISK_PCT=101 MIN_RAM_MB=99999999 run watch
check "đĩa và RAM dưới ngưỡng: báo lỗi" eval 'grep -q "đĩa còn.*RAM còn" "$t/alerts"'
problem() { # <nội dung phải có> <biến=giá trị…>: bản sao lưu vẫn mới nên chỉ lỗi đang thử mới hiện
  local want="$1"; shift
  mkdir -p "$BACKUP_DIR/20200103-0330"; env "$@" bash "$here/watch.sh"; grep -q "MB $want\$" "$t/alerts"
}
reset; touch "$FAKE/curl-fail"
check "web không trả lời: báo lỗi" problem "web không trả lời" X=1
reset; echo 'node -e' >"$FAKE/fail"
check "web không gọi được api: báo lỗi" problem "web không gọi được api" X=1
reset
check "có PUBLIC_URL mà không có tunnel: báo lỗi" problem "cloudflared không có container" PUBLIC_URL=http://pub
check "có gọi địa chỉ công khai" grep -q http://pub/privacy "$FAKE/curl"
reset; touch "$FAKE/hang"; run watch
check "docker treo: lệnh bị cắt và báo lỗi" eval 'grep -q "docker không trả lời" "$t/alerts"'
reset; echo compose >"$FAKE/fail"; run watch
check "docker không trả lời: báo lỗi" eval 'grep -q "docker không trả lời" "$t/alerts"'

[ "$failed" -eq 0 ] || { echo "SELFCHECK HỎNG: $failed mục"; exit 1; }
echo "SELFCHECK ĐẠT"

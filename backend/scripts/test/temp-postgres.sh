#!/usr/bin/env bash
# Throwaway PostgreSQL server for backend e2e, so the gate never shares the
# 100-connection server on 127.0.0.1:5432 with the preview and demo stacks.
#
#   temp-postgres.sh start /tmp/hsk-<name>   # prints TEST_DATABASE_URL=...
#   temp-postgres.sh stop  /tmp/hsk-<name>   # stops the server, removes the dir
#
# Uses the machine's own initdb/pg_ctl (Homebrew PostgreSQL 16 on macOS, the
# distro package on Linux). Listens on 127.0.0.1 only, trust auth, no Docker.
set -euo pipefail

# A full `npm run test:e2e` peaked at 80 client connections (gate run 18/12/2026);
# 150 leaves room for a slower machine without starving the app pool.
MAX_CONNECTIONS=150
DB_NAME=hsk_gate_e2e_test
DB_USER=hsk

usage() {
  echo "usage: temp-postgres.sh start|stop /tmp/hsk-<name>" >&2
  exit 2
}

[ $# -eq 2 ] || usage
cmd="$1"
dir="$2"

# Only ever touch a directory we could have created: /tmp/hsk-<something>,
# no "..", and (on stop) one that really is a cluster we made.
case "$dir" in
  /tmp/hsk-?*) ;;
  *) echo "temp-postgres: refusing $dir (must be under /tmp/hsk-)" >&2; exit 2 ;;
esac
case "$dir" in
  */../* | */.. | *//* | *[[:space:]]*) echo "temp-postgres: refusing $dir" >&2; exit 2 ;;
esac

pick_locale() {
  local available
  available="$(locale -a 2>/dev/null || true)"
  for candidate in en_US.UTF-8 en_US.utf8 C.UTF-8 C.utf8; do
    if printf '%s\n' "$available" | grep -qx "$candidate"; then
      echo "$candidate"
      return
    fi
  done
  echo C
}

port_free() {
  ! (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null
}

start() {
  if [ -e "$dir" ]; then
    echo "temp-postgres: $dir already exists" >&2
    exit 1
  fi
  mkdir -p "$dir"
  local loc port
  loc="$(pick_locale)"
  LC_ALL="$loc" initdb -D "$dir/data" -U "$DB_USER" --auth=trust \
    -E UTF8 --locale="$loc" >"$dir/initdb.log" 2>&1
  for port in $(seq 55432 55531); do
    port_free "$port" || continue
    if LC_ALL="$loc" pg_ctl -D "$dir/data" -l "$dir/server.log" -w -t 30 \
      -o "-c listen_addresses=127.0.0.1 -c port=$port -c max_connections=$MAX_CONNECTIONS -c unix_socket_directories=$dir" \
      start >/dev/null; then
      pg_isready -q -h 127.0.0.1 -p "$port" -t 30
      echo "$port" >"$dir/port"
      echo "TEST_DATABASE_URL=postgresql://$DB_USER@127.0.0.1:$port/$DB_NAME"
      return
    fi
    # Only a port race is worth another try; any other failure is real.
    grep -q "Address already in use" "$dir/server.log" 2>/dev/null || {
      echo "temp-postgres: pg_ctl start failed, see $dir/server.log" >&2
      exit 1
    }
  done
  echo "temp-postgres: no free port in 55432-55531" >&2
  exit 1
}

stop() {
  [ -e "$dir" ] || return 0
  if [ -f "$dir/data/PG_VERSION" ]; then
    pg_ctl -D "$dir/data" -m fast -w -t 30 stop >/dev/null 2>&1 \
      || pg_ctl -D "$dir/data" -m immediate -w stop >/dev/null 2>&1 || true
  elif [ -n "$(ls -A "$dir")" ] && [ ! -f "$dir/initdb.log" ]; then
    echo "temp-postgres: $dir is not a temp-postgres directory" >&2
    exit 1
  fi
  rm -rf "$dir"
}

case "$cmd" in
  start) start ;;
  stop) stop ;;
  *) usage ;;
esac

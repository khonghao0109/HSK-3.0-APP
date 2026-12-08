#!/bin/bash
# Shared by prepare.sh and run.sh (M7.4c6): where things are, and how the two
# evaluation processes are started. The two services (rag-api, backend) get
# every value on their command line, with an otherwise empty environment, and
# start outside the packages so that no library picks up a .env file. The npm
# steps of prepare.sh run in backend/ with the caller's environment instead.
set -euo pipefail

: "${EVAL_DIR:?EVAL_DIR: a directory outside the repository for databases exports, answers and reports}"
: "${EVAL_CORE_PG:?EVAL_CORE_PG: core PostgreSQL server, postgresql://user:password@host:port (no database)}"
: "${EVAL_RAG_PG:?EVAL_RAG_PG: pgvector server, postgresql://user:password@host:port (no database)}"
EVAL_NAME="${EVAL_NAME:-hsk_ai_eval}"
EVAL_BACKEND_PORT="${EVAL_BACKEND_PORT:-3322}"
EVAL_RAG_PORT="${EVAL_RAG_PORT:-3321}"

RAG_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="$(cd "$RAG_DIR/../../../backend" && pwd)"
[[ "$EVAL_DIR" = /* ]] || { echo "EVAL_DIR must be an absolute path" >&2; exit 2; }
# Compared as resolved paths (`..`, symlinks), against this checkout and, in a
# worktree, the main one; nothing is created before the check.
real="$EVAL_DIR"; while [ ! -d "$real" ]; do real="$(dirname "$real")"; done
real="$(cd "$real" && pwd -P)"
for top in "$(cd "$RAG_DIR/../../.." && pwd -P)" \
  "$(dirname "$(cd "$RAG_DIR" && git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)")"; do
  case "$real/" in "$top"/*) echo "EVAL_DIR must be outside the repository" >&2; exit 2 ;; esac
done
# A bare server: with a database or a query string the names below would not
# be the databases that are dropped, migrated and written to.
for server in "$EVAL_CORE_PG" "$EVAL_RAG_PG"; do
  [[ "$server" =~ ^postgres(ql)?://[^/?#]+$ ]] || { echo "EVAL_CORE_PG, EVAL_RAG_PG: the server only, no database, query or fragment" >&2; exit 2; }
done
mkdir -p "$EVAL_DIR"

# Names end in _test: the backend's guard for disposable databases accepts them.
CORE_DB="${EVAL_NAME}_core_test"
RAG_DB="${EVAL_NAME}_rag_test"
[[ "$EVAL_NAME" =~ ^[a-z0-9_]+$ ]] || { echo "EVAL_NAME: lower-case letters, digits and _ only" >&2; exit 2; }
CORE_URL="$EVAL_CORE_PG/$CORE_DB"
RAG_URL="$EVAL_RAG_PG/$RAG_DB"
API="http://127.0.0.1:$EVAL_BACKEND_PORT/api/v1"

# The backend listens on every interface (main.ts), so the password of the
# accounts is random per EVAL_DIR (prepare.sh registers them with it, run.sh
# logs in with it) unless the caller gives one, and so is the JWT secret of
# every start. RAG_SECRET stays a fixed test value: rag-api and the proxy are
# loopback only.
[ -n "${EVAL_ACCOUNT_PASSWORD:-}" ] || [ -f "$EVAL_DIR/account-password" ] ||
  ( umask 077; echo "Eval-$(openssl rand -hex 16)" > "$EVAL_DIR/account-password" )
export EVAL_ACCOUNT_PASSWORD="${EVAL_ACCOUNT_PASSWORD:-$(cat "$EVAL_DIR/account-password")}"
RAG_SECRET="test-eval-rag-shared-secret-0123456789abcdef"

PIDS=()
stop_all() { for pid in "${PIDS[@]:-}"; do [ -n "$pid" ] && kill "$pid" 2>/dev/null || true; done; }
trap stop_all EXIT

wait_for() { # url, pid
  for _ in $(seq 1 120); do
    curl -fsS -o /dev/null "$1" 2>/dev/null && return 0
    kill -0 "$2" 2>/dev/null || { echo "process $2 died before $1 answered" >&2; return 1; }
    sleep 1
  done
  echo "timeout waiting for $1" >&2; return 1
}

# start_backend <AI_RAG_URL or ''>: the built backend with the adapters of its
# e2e tests (memory storage, mail and queue), on the disposable database.
start_backend() {
  ( cd "$EVAL_DIR" && exec env -i PATH="$PATH" HOME="$HOME" NODE_ENV=test \
      PORT="$EVAL_BACKEND_PORT" DATABASE_URL="$CORE_URL" \
      JWT_SECRETS="{\"e2e\":\"$(openssl rand -hex 24)\"}" JWT_ACTIVE_KID=e2e JWT_EXPIRES_IN=12h \
      MEDIA_STORAGE_PROVIDER=memory MEDIA_SCANNER_PROVIDER=test MEDIA_INGESTION_ENABLED=true \
      MEDIA_SIGNING_SECRET=test-media-signing-secret-at-least-32-characters \
      MEDIA_METRICS_BEARER_TOKEN=test-media-metrics-token-at-least-32-chars MEDIA_METRICS_PORT=0 \
      JOB_QUEUE_PROVIDER=memory MAIL_PROVIDER=memory MAIL_FROM=noreply@hsk.local APP_PUBLIC_URL=http://localhost:3000 \
      ${1:+AI_CHAT_ENABLED=true AI_RAG_URL="$1" AI_RAG_SHARED_SECRET="$RAG_SECRET"} \
      AI_DAILY_TURNS="${AI_DAILY_TURNS:-10}" \
      AI_PROJECT_DAILY_CAP="${AI_PROJECT_DAILY_CAP:-200}" AI_PROJECT_PER_MINUTE_CAP="${AI_PROJECT_PER_MINUTE_CAP:-30}" \
      node "$BACKEND_DIR/dist/src/main.js" ) >> "$EVAL_DIR/backend.log" 2>&1 &
  BACKEND_PID=$!; PIDS+=("$BACKEND_PID"); echo "backend pid=$BACKEND_PID port=$EVAL_BACKEND_PORT"
  wait_for "$API/levels" "$BACKEND_PID"
}

# Variables of rag-api's command line. The provider comes from the caller's
# environment (default: the fake); a key is passed through, never printed.
# Replaces the calling shell: call it in a subshell, `( rag_exec node … )`,
# so that `$!` of a background start is the process itself.
rag_exec() {
  exec env -i PATH="$PATH" HOME="$HOME" NODE_ENV=development NO_COLOR=1 \
    AI_PROVIDER="${AI_PROVIDER:-fake}" AI_EMBEDDING_DIMENSIONS=768 AI_DATABASE_URL="$RAG_URL" \
    AI_RAG_SHARED_SECRET="$RAG_SECRET" AI_RAG_PORT="$EVAL_RAG_PORT" \
    ${GEMINI_API_KEY:+GEMINI_API_KEY="$GEMINI_API_KEY"} ${AI_CHAT_MODEL:+AI_CHAT_MODEL="$AI_CHAT_MODEL"} \
    ${AI_EMBEDDING_MODEL:+AI_EMBEDDING_MODEL="$AI_EMBEDDING_MODEL"} \
    ${AI_CHAT_THINKING_LEVEL:+AI_CHAT_THINKING_LEVEL="$AI_CHAT_THINKING_LEVEL"} \
    ${AI_RETRIEVAL_MIN_SCORE:+AI_RETRIEVAL_MIN_SCORE="$AI_RETRIEVAL_MIN_SCORE"} \
    ${AI_FAKE_SCRIPT_FILE:+AI_FAKE_SCRIPT_FILE="$AI_FAKE_SCRIPT_FILE"} "$@"
}

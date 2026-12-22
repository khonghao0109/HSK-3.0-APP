#!/usr/bin/env bash
# Frontend Playwright against a real backend in one command (README
# "Playwright với backend thật"): drops and rebuilds its own disposable
# database, seeds it, backfills HSK3_TOPIC, starts the backend, builds the
# frontend and runs Playwright. It stops only the backend it started.
#
#   npm run test:e2e:stack -- [playwright args, e.g. e2e/learner-path.spec.ts]
#
# Env (defaults in brackets): E2E_STACK_DATABASE_URL
# [postgresql://hsk:test-local-postgres@127.0.0.1:5432/hsk_frontend_stack_e2e_test],
# E2E_STACK_BACKEND_PORT [3315], E2E_STACK_FRONTEND_PORT [3300],
# E2E_STACK_LOG_DIR [a new mktemp directory], E2E_STACK_AI [off]: `on` turns the
# AI chat on against e2e/support/fake-rag.mjs (no provider, no key) for
# learner-assistant and learner-matching. Ports differ from the dev ones
# (3100/3200) so a running dev stack is left alone.
set -uo pipefail

URL=${E2E_STACK_DATABASE_URL:-postgresql://hsk:test-local-postgres@127.0.0.1:5432/hsk_frontend_stack_e2e_test}
BACKEND_PORT=${E2E_STACK_BACKEND_PORT:-3315}
FRONTEND_PORT=${E2E_STACK_FRONTEND_PORT:-3300}
LOGS=${E2E_STACK_LOG_DIR:-$(mktemp -d -t hsk-e2e-stack)}
FRONTEND=$(cd "$(dirname "$0")/.." && pwd)
BACKEND="$FRONTEND/../backend"

# The script drops this database, so it must be disposable by name: the rule
# of backend/src/common/utils/assert-disposable-test-database.ts, checked here
# because the DROP runs before the backend guard.
DB_NAME=${URL##*/}
DB_NAME=${DB_NAME%%\?*}
shopt -s nocasematch
if ! [[ $DB_NAME =~ ^[A-Za-z0-9_]+$ &&
  $DB_NAME =~ (^|[_-])(test|e2e|verify|disposable|hardening)([_-][0-9]+)?$ ]]; then
  echo "refusing to drop non-disposable database '$DB_NAME'" >&2
  exit 2
fi
MAINTENANCE_URL="${URL%/*}/postgres"

mkdir -p "$LOGS"
echo "logs: $LOGS"
BACKEND_PID=""
RAG_PID=""
TRANSLATE_PID=""
cleanup() {
  for pid in $BACKEND_PID $RAG_PID $TRANSLATE_PID; do
    kill "$pid" 2>/dev/null
    wait "$pid" 2>/dev/null
  done
}
trap cleanup EXIT

step() {
  local name=$1
  shift
  if ! "$@" >"$LOGS/$name.log" 2>&1; then
    echo "$name failed, see $LOGS/$name.log" >&2
    exit 3
  fi
}

step drop psql "$MAINTENANCE_URL" -v ON_ERROR_STOP=1 \
  -c "DROP DATABASE IF EXISTS \"$DB_NAME\" WITH (FORCE)"

cd "$BACKEND" || exit 3
[ -d node_modules ] || step backend-ci npm ci --ignore-scripts
export NODE_ENV=test DATABASE_URL="$URL" TEST_DATABASE_URL="$URL"
export AUTH_PASSWORD_PEPPER='test-pepper-at-least-16-characters'
step pretest npm run pretest:e2e
export JWT_SECRETS='{"e2e":"test-e2e-jwt-secret-at-least-32-characters"}' JWT_ACTIVE_KID=e2e
export MAIL_PROVIDER=memory MAIL_FROM='noreply@hsk.local'
export MEDIA_STORAGE_PROVIDER=memory MEDIA_SCANNER_PROVIDER=test MEDIA_INGESTION_ENABLED=true
export MEDIA_SIGNING_SECRET='test-media-signing-secret-at-least-32-characters'
export MEDIA_METRICS_BEARER_TOKEN='test-media-metrics-token-at-least-32-chars'
export MEDIA_METRICS_HOST=127.0.0.1 MEDIA_METRICS_PORT=$((BACKEND_PORT + 6000))
export JOB_QUEUE_PROVIDER=memory PORT=$BACKEND_PORT
export APP_PUBLIC_URL="http://127.0.0.1:$FRONTEND_PORT" ALLOWED_ORIGINS="http://127.0.0.1:$FRONTEND_PORT"
if [ "${E2E_STACK_AI:-off}" = on ]; then
  # One fake rag-api for every AI spec; the copies kept outside the repo drifted
  # (an old one dropped actionIds and turned B3 red).
  RAG_PORT=$((BACKEND_PORT + 16))
  export AI_CHAT_ENABLED=true AI_RAG_URL="http://127.0.0.1:$RAG_PORT"
  export AI_RAG_SHARED_SECRET='test-fake-rag-secret-at-least-32-characters'
  export AI_PROJECT_DAILY_CAP=100000 AI_PROJECT_PER_MINUTE_CAP=100000
  export AI_DAILY_TURNS=${AI_DAILY_TURNS:-50}
  export FAKE_RAG_SCRIPT=${FAKE_RAG_SCRIPT:-$LOGS/fake-rag-script.json} LEARNER_AI_E2E=on
  FAKE_RAG_PORT=$RAG_PORT FAKE_RAG_DELAY_MS=5 FAKE_RAG_SECRET=$AI_RAG_SHARED_SECRET \
    node "$FRONTEND/e2e/support/fake-rag.mjs" >"$LOGS/fake-rag.log" 2>&1 &
  RAG_PID=$!
fi
# Q569: the backend's machine translation goes to a fake, never to Google.
TRANSLATE_PORT=$((BACKEND_PORT + 17))
export DICTIONARY_TRANSLATE_URL="http://127.0.0.1:$TRANSLATE_PORT/translate_a/single"
FAKE_TRANSLATE_PORT=$TRANSLATE_PORT node "$FRONTEND/e2e/support/fake-google-translate.mjs" \
  >"$LOGS/fake-translate.log" 2>&1 &
TRANSLATE_PID=$!
step seed npm run test:seed:frontend-console
# learner-courses and learner-lesson need the HSK3_TOPIC course, which the seed
# does not create.
step backfill npm run content:course:backfill
step backend-build npm run build
node dist/src/main >"$LOGS/backend.log" 2>&1 &
BACKEND_PID=$!
HEALTH="http://127.0.0.1:$BACKEND_PORT/api/v1/health"
for _ in $(seq 1 60); do
  # A backend that exited (e.g. port taken) must not pass on someone else's.
  kill -0 "$BACKEND_PID" 2>/dev/null || {
    echo "backend exited, see $LOGS/backend.log" >&2
    exit 3
  }
  curl -sf "$HEALTH" >/dev/null && break
  sleep 1
done
curl -sf "$HEALTH" >/dev/null || {
  echo "backend did not become healthy, see $LOGS/backend.log" >&2
  exit 3
}
kill -0 "$TRANSLATE_PID" 2>/dev/null || {
  echo "fake-google-translate exited, see $LOGS/fake-translate.log" >&2
  exit 3
}
# A fake rag-api that could not bind its port would only show up as AI test failures.
[ -z "$RAG_PID" ] || kill -0 "$RAG_PID" 2>/dev/null || {
  echo "fake-rag exited, see $LOGS/fake-rag.log" >&2
  exit 3
}

cd "$FRONTEND" || exit 3
# Playwright fixtures read TEST_DATABASE_URL (e2e/support/disposable-db.ts).
unset NODE_ENV PORT DATABASE_URL
export PLAYWRIGHT_PORT=$FRONTEND_PORT
export PLAYWRIGHT_BACKEND_URL="http://127.0.0.1:$BACKEND_PORT/api/v1"
export BACKEND_API_URL="http://127.0.0.1:$BACKEND_PORT"
export APP_ORIGIN="http://127.0.0.1:$FRONTEND_PORT"
export BFF_REQUEST_TIMEOUT_MS=8000
export SESSION_COOKIE_NAME=hsk_admin_session LEARNER_SESSION_COOKIE_NAME=hsk_learner_session
step frontend-build npm run build
npx playwright test "$@" 2>&1 | tee "$LOGS/playwright.log"
exit "${PIPESTATUS[0]}"

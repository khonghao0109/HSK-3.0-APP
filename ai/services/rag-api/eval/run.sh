#!/bin/bash
# M7.4c6: ONE command for the whole evaluation set (eval/README.md). Starts
# rag-api and the backend on the databases prepare.sh built, runs every
# question that has no result yet in $EVAL_DIR/$EVAL_RUN, writes the report
# and stops both. Exit code 75: a limit stopped it; run it again later.
# Provider: AI_PROVIDER=fake (default) or gemini with GEMINI_API_KEY,
# AI_CHAT_MODEL, AI_EMBEDDING_MODEL and optionally AI_CHAT_THINKING_LEVEL in
# the caller's environment.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

[ -f "$EVAL_DIR/fixture.json" ] || { echo "No $EVAL_DIR/fixture.json: run prepare.sh first" >&2; exit 2; }
OUT="$EVAL_DIR/${EVAL_RUN:-run}"
mkdir -p "$OUT"
if [ "${AI_PROVIDER:-fake}" = fake ]; then
  # Scripted answers by question text, and no score floor: the fake's vectors are random.
  export AI_FAKE_SCRIPT_FILE="${AI_FAKE_SCRIPT_FILE:-$RAG_DIR/eval/fake-script.json}"
  export AI_RETRIEVAL_MIN_SCORE="${AI_RETRIEVAL_MIN_SCORE:-0}"
fi
# The backend calls rag-api through the runner's recording proxy.
PROXY_PORT="$(node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')"

cd "$EVAL_DIR"
( rag_exec node "$RAG_DIR/dist/src/main.js" ) >> "$OUT/rag-api.log" 2>&1 &
RAG_PID=$!; PIDS+=("$RAG_PID"); echo "rag-api pid=$RAG_PID port=$EVAL_RAG_PORT"
wait_for "http://127.0.0.1:$EVAL_RAG_PORT/health" "$RAG_PID"
start_backend "http://127.0.0.1:$PROXY_PORT"

code=0
AI_RAG_SHARED_SECRET="$RAG_SECRET" node "$RAG_DIR/dist/scripts/eval-run.js" \
  --out "$OUT" --fixture "$EVAL_DIR/fixture.json" --backend-url "$API" \
  --rag-url "http://127.0.0.1:$EVAL_RAG_PORT" --proxy-port "$PROXY_PORT" --rag-log "$OUT/rag-api.log" \
  --turns-per-minute "${EVAL_TURNS_PER_MINUTE:-6}" || code=$?
exit "$code"

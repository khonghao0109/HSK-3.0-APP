#!/bin/bash
# M7.4c6: builds the two evaluation databases from committed content only
# (eval/README.md). Drops and recreates <EVAL_NAME>_core_test and
# <EVAL_NAME>_rag_test, then writes $EVAL_DIR/fixture.json and export.jsonl.
# Needs: `npm run build` done in backend and in rag-api; psql; both servers up.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

psql "$EVAL_CORE_PG/postgres" -v ON_ERROR_STOP=1 -qc "DROP DATABASE IF EXISTS \"$CORE_DB\" WITH (FORCE)"
psql "$EVAL_RAG_PG/postgres" -v ON_ERROR_STOP=1 -qc "DROP DATABASE IF EXISTS \"$RAG_DB\" WITH (FORCE)" -c "CREATE DATABASE \"$RAG_DB\""

cd "$BACKEND_DIR"
export NODE_ENV=test DATABASE_URL="$CORE_URL" TEST_DATABASE_URL="$CORE_URL"
npm run --silent pretest:e2e                      # creates the database, applies the migrations
npm run --silent seed:dictionary                  # levels and words (scripts/dictionary/parsed, published)
for batch in content/hsk1/meanings/batch-*.json; do
  npm run --silent content:import:meanings -- --file "$batch" > /dev/null
done
npm run --silent content:import:grammar           # content/hsk1/grammar/points.json, published

start_backend ''
# Admin and learner accounts, the 25 pilot lessons (imported as drafts by the
# project's importer, then approved and published through the CMS routes), AI
# access, the exam attempts of explain_wrong and the expected source keys.
API_BASE_URL="$API" npm run --silent ai-eval:prepare -- \
  --questions "$RAG_DIR/eval/questions.json" --out "$EVAL_DIR/fixture.json" --accounts "${EVAL_ACCOUNTS:-8}"
npm run --silent content:course:backfill
npm run --silent content:export:ai -- --out "$EVAL_DIR/export.jsonl"
kill "$BACKEND_PID"; wait "$BACKEND_PID" 2>/dev/null || true

cd "$EVAL_DIR"
( rag_exec node "$RAG_DIR/dist/scripts/migrate.js" )
# 60 a minute is the ingest default; the fake provider has no limit.
( rag_exec node "$RAG_DIR/dist/scripts/ingest.js" --file "$EVAL_DIR/export.jsonl" \
    --embeds-per-minute "${EVAL_EMBEDS_PER_MINUTE:-60}" )
echo "prepared: $EVAL_DIR/fixture.json"

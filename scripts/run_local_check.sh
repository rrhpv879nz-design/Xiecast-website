#!/usr/bin/env bash
# Run one verified local model through the workforce, then stop it.
# This host has 15 GB RAM: one role at a time.
set -eu

ROLE="${1:-manager}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MODELS_DIR="${XIE_MODELS_DIR:-/workspace/models}"
LLAMA_SERVER="${LLAMA_SERVER:-/workspace/llama.cpp/build/bin/llama-server}"
if [ ! -x "$LLAMA_SERVER" ]; then
  LLAMA_SERVER="$(command -v llama-server || true)"
fi
if [ -z "$LLAMA_SERVER" ] || [ ! -x "$LLAMA_SERVER" ]; then
  echo "llama-server not found. Build llama.cpp or set LLAMA_SERVER." >&2
  exit 1
fi

case "$ROLE" in
  manager)
    MODEL="$MODELS_DIR/Qwen_Qwen3-8B-Q4_K_M.gguf"
    PORT="${XIE_MANAGER_PORT:-8081}"
    ALIAS="qwen3-8b-manager"
    export XIE_MANAGER_PROVIDER=openai
    export XIE_MANAGER_API_KEY=local
    export XIE_MANAGER_MODEL="$ALIAS"
    export XIE_MANAGER_API_URL="http://127.0.0.1:$PORT/v1/chat/completions"
    ;;
  red_team|red-team)
    MODEL="$MODELS_DIR/Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf"
    PORT="${XIE_RED_TEAM_PORT:-8082}"
    ALIAS="llama-3.1-8b-red-team"
    export XIE_RED_TEAM_PROVIDER=openai
    export XIE_RED_TEAM_API_KEY=local
    export XIE_RED_TEAM_MODEL="$ALIAS"
    export XIE_RED_TEAM_API_URL="http://127.0.0.1:$PORT/v1/chat/completions"
    ;;
  *)
    echo "usage: $0 manager|red_team" >&2
    exit 2
    ;;
esac

[ -f "$MODEL" ] || { echo "missing model: $MODEL" >&2; exit 1; }

"$LLAMA_SERVER" -m "$MODEL" --host 127.0.0.1 --port "$PORT" -c 2048 -t 4 --alias "$ALIAS" > "/tmp/xie_local_${ROLE}.log" 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT INT TERM

for _ in $(seq 1 120); do
  if curl -fsS "http://127.0.0.1:$PORT/v1/models" >/dev/null 2>&1; then break; fi
  sleep 1
done
curl -fsS "http://127.0.0.1:$PORT/v1/models" >/dev/null || {
  echo "model did not start; see /tmp/xie_local_${ROLE}.log" >&2
  exit 1
}

cd "$ROOT"
STATUS=0
time python3 scripts/ai_workforce.py || STATUS=$?
kill "$SERVER_PID" 2>/dev/null || true
wait "$SERVER_PID" 2>/dev/null || true
exit "$STATUS"

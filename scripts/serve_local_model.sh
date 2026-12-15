#!/usr/bin/env bash
# Start one verified local model as an OpenAI-compatible endpoint.
# This host has 15 GB RAM: run the manager OR the red team, not both.
set -eu

ROLE="${1:-manager}"
MODELS_DIR="${XIE_MODELS_DIR:-/workspace/models}"

case "$ROLE" in
  manager)
    MODEL="$MODELS_DIR/Qwen_Qwen3-8B-Q4_K_M.gguf"
    PORT="${XIE_MANAGER_PORT:-8081}"
    ALIAS="qwen3-8b-manager"
    ;;
  red_team|red-team)
    MODEL="$MODELS_DIR/Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf"
    PORT="${XIE_RED_TEAM_PORT:-8082}"
    ALIAS="llama-3.1-8b-red-team"
    ;;
  *)
    echo "usage: $0 manager|red_team" >&2
    exit 2
    ;;
esac

if ! command -v llama-server >/dev/null 2>&1; then
  echo "llama-server is not installed. Build llama.cpp first; see docs/FLIGHT_DISRUPTION_ALERTS.md." >&2
  exit 1
fi
if [ ! -f "$MODEL" ]; then
  echo "missing model: $MODEL" >&2
  exit 1
fi

echo "starting $ROLE on http://127.0.0.1:$PORT/v1/chat/completions"
echo "model: $ALIAS"
exec llama-server -m "$MODEL" --host 127.0.0.1 --port "$PORT" --ctx-size 8192 --threads 4 --alias "$ALIAS"

#!/usr/bin/env bash
# Run the full team with both local models, one at a time.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
exec python3 scripts/ai_workforce.py --local-team

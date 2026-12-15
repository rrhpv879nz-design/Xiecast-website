#!/usr/bin/env bash
# Local safety net: commit and push any working-tree change every five minutes.
# GitHub Actions still owns the data feeds; this only protects hand edits.
set -u
cd "$(dirname "$0")/.."
echo $$ > /tmp/xiecast-autosave.pid
while true; do
  sleep 300
  if git diff --quiet && git diff --cached --quiet; then
    continue
  fi
  git add -A
  git -c user.name="openhands" -c user.email="openhands@all-hands.dev" commit -m "Autosave $(date -u +%Y-%m-%dT%H:%MZ)" >/dev/null 2>&1 || continue
  if ! git push origin main >/dev/null 2>&1; then
    git pull --rebase -X ours origin main >/dev/null 2>&1 || { git rebase --abort >/dev/null 2>&1; continue; }
    git push origin main >/dev/null 2>&1 || true
  fi
done

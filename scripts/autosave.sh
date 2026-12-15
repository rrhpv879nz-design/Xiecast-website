#!/usr/bin/env bash
# Local safety net: commit and push any working-tree change every 15 minutes.
# Short-lived patch copies live in /tmp and are deleted after one hour.
# GitHub Actions still owns the data feeds; this only protects hand edits.
set -u
cd "$(dirname "$0")/.."
echo $$ > /tmp/xiecast-autosave.pid
BACKUP_DIR=/tmp/xiecast-autosave-backups
mkdir -p "$BACKUP_DIR"
( while true; do find "$BACKUP_DIR" -type f -mmin +60 -delete 2>/dev/null || true; sleep 300; done ) &
save() {
  find "$BACKUP_DIR" -type f -mmin +60 -delete 2>/dev/null || true
  git diff > "$BACKUP_DIR/autosave-$(date -u +%Y%m%dT%H%MZ).patch" 2>/dev/null || true
  if git diff --quiet && git diff --cached --quiet && [ -z "$(git ls-files --others --exclude-standard)" ]; then
    return
  fi
  git add -A
  git -c user.name="openhands" -c user.email="openhands@all-hands.dev" commit -m "Autosave $(date -u +%Y-%m-%dT%H:%MZ)" >/dev/null 2>&1 || return
  if ! git push origin main >/dev/null 2>&1; then
    git pull --rebase -X ours origin main >/dev/null 2>&1 || { git rebase --abort >/dev/null 2>&1; return; }
    git push origin main >/dev/null 2>&1 || true
  fi
}
while true; do
  save
  sleep 900
done

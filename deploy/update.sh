#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  Meat Marine API – install the latest code from GitHub on the server.
#  Run as the normal user (no sudo) from inside the repository:
#    bash deploy/update.sh
#  Steps: git pull → install packages → back up the database → update tables
#         → build → restart the API → health check.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

SERVICE=meat-marine-api
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="$REPO_DIR/backend"

say() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
die() { printf '\033[0;31m✘ %s\033[0m\n' "$*" >&2; exit 1; }

[[ $EUID -ne 0 ]] || die "Run without sudo:  bash deploy/update.sh"
[[ -f "$BACKEND_DIR/.env" ]] || die "backend/.env not found – run the first-time setup: sudo bash deploy/ec2-setup.sh"

say "Getting the latest code"
cd "$REPO_DIR"
BEFORE=$(git rev-parse --short HEAD)
git pull --ff-only
AFTER=$(git rev-parse --short HEAD)
echo "Version $BEFORE → $AFTER"

cd "$BACKEND_DIR"
say "Installing packages"
npm ci --include=dev --no-audit --no-fund

if [[ -x /usr/local/sbin/meat-marine-backup ]]; then
  say "Backing up the database before updating tables"
  sudo /usr/local/sbin/meat-marine-backup
fi

say "Updating database tables"
npx prisma migrate deploy

say "Building"
npm run build

say "Restarting the API"
sudo systemctl restart "$SERVICE"
PORT=$(grep -E '^PORT=' .env | tail -1 | cut -d= -f2)
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${PORT:-4000}/health" >/dev/null 2>&1; then
    printf '\033[0;32m✔ Updated to %s and running\033[0m\n' "$AFTER"
    exit 0
  fi
  sleep 1
done
sudo journalctl -u "$SERVICE" -n 30 --no-pager || true
die "The API did not come back. Read the log above, fix the problem and run this script again."

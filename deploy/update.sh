#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  Meat Marine API – install the latest code from GitHub on the server.
#  Run as the normal user (no sudo) from inside the repository:
#    bash deploy/update.sh
#  Steps: git pull → install packages → back up the database → update tables
#         → build the API and the admin web panel → restart the API → health check.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

SERVICE=meat-marine-api
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="$REPO_DIR/backend"
ADMIN_DIR="$REPO_DIR/admin"

say() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
die() { printf '\033[0;31m✘ %s\033[0m\n' "$*" >&2; exit 1; }

# https://<domain> once a domain is set up in nginx, otherwise http://<this server's public IP>
site_url() {
  local domain token ip
  domain=$(awk '/server_name/ { gsub(";", ""); print $2; exit }' /etc/nginx/sites-available/meat-marine 2>/dev/null || true)
  if [[ -n $domain && $domain != _ ]]; then echo "https://$domain"; return; fi
  token=$(curl -fsS -m 2 -X PUT http://169.254.169.254/latest/api/token -H 'X-aws-ec2-metadata-token-ttl-seconds: 60' 2>/dev/null || true)
  ip=$(curl -fsS -m 2 ${token:+-H "X-aws-ec2-metadata-token: $token"} http://169.254.169.254/latest/meta-data/public-ipv4 2>/dev/null || true)
  echo "http://${ip:-<server-ip>}"
}

[[ $EUID -ne 0 ]] || die "Run without sudo:  bash deploy/update.sh"
[[ -f "$BACKEND_DIR/.env" ]] || die "backend/.env not found – run the first-time setup: sudo bash deploy/ec2-setup.sh"

say "Getting the latest code"
cd "$REPO_DIR"
BEFORE=$(git rev-parse --short HEAD)
git pull --ff-only
AFTER=$(git rev-parse --short HEAD)
echo "Version $BEFORE → $AFTER"

# bash keeps running the old copy of this file, so start the new one if the pull changed it
if [[ -z ${MM_UPDATE_RESTARTED:-} && $BEFORE != "$AFTER" ]] && ! git diff --quiet "$BEFORE" "$AFTER" -- deploy/update.sh; then
  say "This update script changed – running the new version"
  MM_UPDATE_RESTARTED=1 exec bash "$REPO_DIR/deploy/update.sh"
fi

cd "$BACKEND_DIR"
say "Installing packages"
npm ci --include=dev --no-audit --no-fund

if [[ -x /usr/local/sbin/meat-marine-backup ]]; then
  say "Backing up the database before updating tables"
  sudo /usr/local/sbin/meat-marine-backup
fi

say "Updating database tables"
npx prisma migrate deploy

say "Building the API"
npm run build

if [[ -f "$ADMIN_DIR/package.json" ]]; then
  say "Building the admin web panel"
  # a problem here must not stop the API update; the panel keeps its last working version
  if ! (cd "$ADMIN_DIR" && npm ci --include=dev --no-audit --no-fund && npm run build); then
    printf '\033[0;33m! The admin panel did not build (see above). The API is still updated.\033[0m\n'
  fi
fi

say "Restarting the API"
sudo systemctl restart "$SERVICE"
PORT=$(grep -E '^PORT=' .env | tail -1 | cut -d= -f2)
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${PORT:-4000}/health" >/dev/null 2>&1; then
    printf '\033[0;32m✔ Updated to %s and running\033[0m\n' "$AFTER"
    [[ -f "$ADMIN_DIR/dist/index.html" ]] && echo "Admin panel: $(site_url)/admin"
    exit 0
  fi
  sleep 1
done
sudo journalctl -u "$SERVICE" -n 30 --no-pager || true
die "The API did not come back. Read the log above, fix the problem and run this script again."

#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  Meat Marine API – one-time server setup for Ubuntu 24.04 LTS (AWS EC2)
#
#    1. Clone the repository as the normal "ubuntu" user (see deploy/README.md)
#    2. cd MeatMarine && sudo bash deploy/ec2-setup.sh
#
#  Installs Node.js, PostgreSQL, nginx and a free SSL certificate, creates the
#  database and tables, loads the catalog on the first run, and starts the API
#  as a service that restarts automatically (also after a reboot).
#
#  Safe to run again: the existing backend/.env (secrets, DB password) and all
#  data are kept. Answers can also be passed as variables, for example:
#    sudo DOMAIN=api.example.com CERTBOT_EMAIL=you@example.com bash deploy/ec2-setup.sh
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

NODE_MAJOR=22
SERVICE=meat-marine-api
DEFAULT_DB_NAME=meat_marine
DEFAULT_DB_USER=meatmarine
CONF_DIR=/etc/meat-marine
CONF_FILE="$CONF_DIR/setup.conf"

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="$REPO_DIR/backend"
ENV_FILE="$BACKEND_DIR/.env"

say()  { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
ok()   { printf '\033[0;32m✔ %s\033[0m\n' "$*"; }
warn() { printf '\033[0;33m! %s\033[0m\n' "$*"; }
die()  { printf '\033[0;31m✘ %s\033[0m\n' "$*" >&2; exit 1; }

# ask VAR "Question" [default] [secret]
ask() {
  local __var=$1 __question=$2 __default=${3-} __secret=${4-} __answer=''
  if [[ -t 0 ]]; then
    if [[ -n $__secret ]]; then
      read -rsp "$__question: " __answer
      echo
    else
      read -rp "$__question${__default:+ [$__default]}: " __answer
    fi
  fi
  printf -v "$__var" '%s' "${__answer:-$__default}"
}

# value of KEY in backend/.env (without quotes)
env_get() {
  local line
  line=$(grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -1 || true)
  line=${line#*=}
  line=${line%\"}
  line=${line#\"}
  printf '%s' "$line"
}

# text safe to put inside double quotes in .env
clean() { printf '%s' "$1" | tr -d '"\\' ; }

# ── checks ───────────────────────────────────────────────────────────────────
[[ $EUID -eq 0 ]] || die "Please run with sudo:  sudo bash deploy/ec2-setup.sh"
[[ -f "$BACKEND_DIR/package.json" ]] || die "backend/ not found – run this from inside the cloned repository"
# shellcheck disable=SC1091
. /etc/os-release
[[ "${ID:-}" == ubuntu ]] || die "This script is made for Ubuntu (found: ${PRETTY_NAME:-unknown})"
APP_USER="$(stat -c %U "$REPO_DIR")"
[[ "$APP_USER" != root ]] || die "Clone the repository as the normal user (ubuntu), not as root"
cd /tmp
as_app() { sudo -u "$APP_USER" -H bash -c "cd '$BACKEND_DIR' && $1"; }

mkdir -p "$CONF_DIR"
chmod 700 "$CONF_DIR"
PREV_DOMAIN='' PREV_CERTBOT_EMAIL='' PREV_ADMIN_PHONE=''
# shellcheck disable=SC1090
[[ -f "$CONF_FILE" ]] && . "$CONF_FILE"
DOMAIN=${DOMAIN:-$PREV_DOMAIN}
CERTBOT_EMAIL=${CERTBOT_EMAIL:-$PREV_CERTBOT_EMAIL}
ADMIN_PHONE=${ADMIN_PHONE:-$PREV_ADMIN_PHONE}

# ── questions ────────────────────────────────────────────────────────────────
say "A few questions (press Enter to accept the value in [brackets])"
ask DOMAIN "API domain, e.g. api.meatmarine.in (leave empty to use the server IP for now)" "$DOMAIN"
DOMAIN=$(printf '%s' "$DOMAIN" | tr '[:upper:]' '[:lower:]' | sed -E 's#^https?://##; s#/.*$##; s/[[:space:]]//g')
if [[ -n $DOMAIN ]]; then
  ask CERTBOT_EMAIL "Your email (for SSL certificate expiry notices)" "$CERTBOT_EMAIL"
fi

NEW_ENV=no
if [[ ! -f $ENV_FILE ]]; then
  NEW_ENV=yes
  ask ADMIN_PHONE "Owner's mobile number for the admin login (10 digits)" "$ADMIN_PHONE"
  ADMIN_PHONE=$(printf '%s' "$ADMIN_PHONE" | tr -cd '0-9' | tail -c 10)
  [[ -z $ADMIN_PHONE || $ADMIN_PHONE =~ ^[6-9][0-9]{9}$ ]] || die "Mobile number must be 10 digits starting with 6-9"

  echo
  echo "Razorpay keys: Dashboard → Account & Settings → API Keys. Test keys start with rzp_test_."
  ask RZP_KEY_ID "Razorpay Key ID (press Enter to add it later)" ""
  RZP_KEY_SECRET=''
  [[ -n $RZP_KEY_ID ]] && ask RZP_KEY_SECRET "Razorpay Key Secret (hidden)" "" secret

  echo
  echo "MSG91 sends the OTP SMS. Until it is approved, OTPs are written to the server log."
  ask MSG91_KEY "MSG91 Auth Key (press Enter to add it later)" ""
  MSG91_TEMPLATE=''
  [[ -n $MSG91_KEY ]] && ask MSG91_TEMPLATE "MSG91 OTP Template ID" ""

  echo
  echo "Your shop (used for delivery area and slots). Get latitude/longitude from Google Maps:"
  echo "long-press your shop → the numbers at the top, e.g. 12.9815, 80.2180. Enter keeps the demo shop."
  ask STORE_NAME "Store name" "Meat Marine – Velachery"
  ask STORE_ADDRESS "Store address" "100 Feet Bypass Road, Velachery, Chennai 600042"
  ask STORE_CITY "City" "Chennai"
  ask STORE_LAT "Latitude" "12.9815"
  ask STORE_LNG "Longitude" "80.218"
  ask STORE_PHONE "Store phone (+91…)" "+919000000000"
  ask STORE_RADIUS_KM "Delivery radius in km" "12"
  ask STORE_PINCODES "Delivery pincodes, comma separated" "600042,600041,600020,600090,600096,600097,600091,600088,600032,600015,600017,600061,600100,600119"
fi

{
  echo "# saved answers from deploy/ec2-setup.sh"
  printf 'PREV_DOMAIN=%q\nPREV_CERTBOT_EMAIL=%q\nPREV_ADMIN_PHONE=%q\n' "$DOMAIN" "$CERTBOT_EMAIL" "$ADMIN_PHONE"
} > "$CONF_FILE"
chmod 600 "$CONF_FILE"

# ── system packages ──────────────────────────────────────────────────────────
say "Installing system packages (this takes a few minutes)"
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
apt-get update -y
apt-get upgrade -y
apt-get install -y ca-certificates curl gnupg git openssl nginx certbot python3-certbot-nginx ufw postgresql
timedatectl set-timezone Asia/Kolkata || true
ok "System packages installed"

# swap helps small servers (t3.micro / t3.small) build the app
if ! swapon --show | grep -q . && (( $(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo) < 3000 )); then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  ok "Added 2 GB swap"
fi

if ! command -v node >/dev/null || [[ "$(node -p 'process.versions.node.split(".")[0]')" != "$NODE_MAJOR" ]]; then
  say "Installing Node.js $NODE_MAJOR"
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" -o /tmp/nodesource_setup.sh
  bash /tmp/nodesource_setup.sh
  apt-get install -y nodejs
fi
NODE_BIN="$(command -v node)"
ok "Node.js $(node -v)"

# ── backend/.env ─────────────────────────────────────────────────────────────
if [[ $NEW_ENV == yes ]]; then
  say "Creating backend/.env with new secrets"
  DB_NAME=$DEFAULT_DB_NAME
  DB_USER=$DEFAULT_DB_USER
  DB_PASS=$(openssl rand -hex 24)
  # Real SMS OTP needs Razorpay keys too: the API refuses to start with simulated payments once SMS is on
  if [[ -n $MSG91_KEY && -n $MSG91_TEMPLATE && -n $RZP_KEY_ID && -n $RZP_KEY_SECRET ]]; then
    OTP_PROVIDER=msg91 ALLOW_CONSOLE_OTP=no
  else
    OTP_PROVIDER=console ALLOW_CONSOLE_OTP=yes
    if [[ -n $MSG91_KEY && -n $MSG91_TEMPLATE ]]; then
      warn "MSG91 keys saved, but OTPs stay in test mode until Razorpay keys are added too (deploy/README.md → OTP, step 6)"
    fi
  fi
  (
    umask 077
    cat > "$ENV_FILE" <<EOF
# Meat Marine API – production settings (created by deploy/ec2-setup.sh on $(date +%F))
# Keep this file secret. After changing it run:  sudo systemctl restart $SERVICE
NODE_ENV=production
HOST=127.0.0.1
PORT=4000
CORS_ORIGINS=*
APP_TIMEZONE=Asia/Kolkata

DATABASE_URL=postgresql://$DB_USER:$DB_PASS@localhost:5432/$DB_NAME?schema=public

JWT_ACCESS_SECRET=$(openssl rand -hex 32)
JWT_REFRESH_SECRET=$(openssl rand -hex 32)
OTP_SECRET=$(openssl rand -hex 32)
ACCESS_TOKEN_TTL=15m
REFRESH_TOKEN_TTL_DAYS=30

# ---------- OTP (SMS) ----------
# console = OTPs are only written to the server log (testing before launch – customers cannot log in)
# msg91   = real SMS through MSG91 (needs DLT approval – see deploy/README.md), then set ALLOW_CONSOLE_OTP=no
OTP_PROVIDER=$OTP_PROVIDER
ALLOW_CONSOLE_OTP=$ALLOW_CONSOLE_OTP
# Testing only: yes = the app shows a customer's login code on screen (never for staff numbers). Console OTP only.
OTP_ON_SCREEN=no
MSG91_AUTH_KEY=$MSG91_KEY
MSG91_TEMPLATE_ID=$MSG91_TEMPLATE

# Test logins: numbers listed here always log in with TEST_LOGIN_OTP and never get an SMS
# (testers before DLT, Play Store / App Store review). Comma separated 10-digit numbers.
# Staff accounts always get a real OTP. Empty = off.
TEST_LOGIN_PHONES=
TEST_LOGIN_OTP=$(shuf -i 100000-999999 -n 1)

# ---------- Payments (Razorpay) ----------
# Empty keys = simulated payments, only allowed while OTP_PROVIDER=console
RAZORPAY_KEY_ID=$RZP_KEY_ID
RAZORPAY_KEY_SECRET=$RZP_KEY_SECRET
# Paste this same value in Razorpay Dashboard → Webhooks
RAZORPAY_WEBHOOK_SECRET=$(openssl rand -hex 20)

# ---------- Business rules (amounts in paise: 100 = ₹1) ----------
MIN_ORDER_VALUE=19900
DELIVERY_FEE=3900
FREE_DELIVERY_ABOVE=49900
EXPRESS_FEE=2900
REFERRAL_REWARD=10000
PAYMENT_TIMEOUT_MINUTES=15
CANCEL_WINDOW_STATUSES=PLACED,CONFIRMED

# ---------- Your store (first install, and later: npm run store:sync) ----------
STORE_NAME="$(clean "$STORE_NAME")"
STORE_ADDRESS="$(clean "$STORE_ADDRESS")"
STORE_CITY="$(clean "$STORE_CITY")"
STORE_LAT=$(clean "$STORE_LAT")
STORE_LNG=$(clean "$STORE_LNG")
STORE_PHONE=$(clean "$STORE_PHONE" | tr -d ' ')
STORE_RADIUS_KM=$(clean "$STORE_RADIUS_KM")
STORE_PINCODES=$(clean "$STORE_PINCODES" | tr -d ' ')
STORE_OPEN_TIME=06:00
STORE_CLOSE_TIME=22:00
STORE_EXPRESS_MINUTES=90
EOF
  )
  chown "$APP_USER": "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  ok "backend/.env created (only readable by $APP_USER)"
else
  ok "Keeping the existing backend/.env"
fi

API_PORT=$(env_get PORT)
API_PORT=${API_PORT:-4000}
DB_URL=$(env_get DATABASE_URL)
[[ $DB_URL =~ ^postgres(ql)?://([^:/@]+):([^@]+)@([^:/?]+)(:([0-9]+))?/([^?]+) ]] || die "Could not read DATABASE_URL from backend/.env"
DB_USER=${BASH_REMATCH[2]}
DB_PASS=${BASH_REMATCH[3]}
DB_HOST=${BASH_REMATCH[4]}
DB_NAME=${BASH_REMATCH[7]}

# ── database ─────────────────────────────────────────────────────────────────
if [[ $DB_HOST == localhost || $DB_HOST == 127.0.0.1 ]]; then
  say "Preparing PostgreSQL database '$DB_NAME'"
  systemctl enable --now postgresql >/dev/null
  pg() { sudo -u postgres psql -v ON_ERROR_STOP=1 -qtA "$@"; }
  if [[ $NEW_ENV == yes ]]; then
    # new .env → (re)set the password to the one just generated
    pg -v user="$DB_USER" -v pass="$DB_PASS" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'user', :'pass') WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'user') \gexec
SELECT format('ALTER ROLE %I LOGIN PASSWORD %L', :'user', :'pass') \gexec
SQL
  else
    pg -v user="$DB_USER" -v pass="$DB_PASS" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'user', :'pass') WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'user') \gexec
SQL
  fi
  pg -v db="$DB_NAME" -v user="$DB_USER" <<'SQL'
SELECT format('CREATE DATABASE %I OWNER %I', :'db', :'user') WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'db') \gexec
SQL
  ok "Database ready (PostgreSQL only listens on this server, not on the internet)"

  # daily backup, kept for 14 days
  cat > /usr/local/sbin/meat-marine-backup <<EOF
#!/bin/sh
# Daily database backup (created by deploy/ec2-setup.sh). Restore: pg_restore --clean -d $DB_NAME FILE
set -e
DIR=/var/backups/meat-marine
mkdir -p "\$DIR" && chmod 700 "\$DIR"
runuser -u postgres -- pg_dump -Fc $DB_NAME > "\$DIR/$DB_NAME-\$(date +%F-%H%M).dump"
find "\$DIR" -name '*.dump' -mtime +14 -delete
EOF
  chmod 700 /usr/local/sbin/meat-marine-backup
  printf '#!/bin/sh\n/usr/local/sbin/meat-marine-backup\n' > /etc/cron.daily/meat-marine-backup
  chmod 755 /etc/cron.daily/meat-marine-backup
  ok "Daily database backup set up in /var/backups/meat-marine"
else
  warn "DATABASE_URL points to $DB_HOST – skipping local PostgreSQL setup (managed database)"
fi

# ── build the API and create the tables ──────────────────────────────────────
say "Installing packages and building the API"
as_app "npm ci --include=dev --no-audit --no-fund"
as_app "npx prisma migrate deploy"
as_app "npm run build"
ok "API built and database tables are up to date"

if [[ -f "$REPO_DIR/admin/package.json" ]]; then
  say "Building the admin web panel"
  as_app "cd ../admin && npm ci --include=dev --no-audit --no-fund && npm run build"
  ok "Admin web panel built (opens at /admin)"
fi

STORE_COUNT=$(PGPASSWORD="$DB_PASS" psql -h "$DB_HOST" -U "$DB_USER" -d "$DB_NAME" -qtAc 'SELECT count(*) FROM "Store"')
if [[ $STORE_COUNT == 0 ]]; then
  if [[ -n $ADMIN_PHONE ]]; then
    say "First install: loading the catalog (34 products, categories, slots, coupons)"
    as_app "env ALLOW_PRODUCTION_SEED=yes ADMIN_PHONE='$ADMIN_PHONE' npm run -s db:seed"
  else
    warn "Catalog not loaded – run the setup again and enter the owner's mobile number"
  fi
else
  ok "Catalog already loaded (existing data kept)"
fi

# ── API service ──────────────────────────────────────────────────────────────
say "Starting the API service"
cat > "/etc/systemd/system/$SERVICE.service" <<EOF
[Unit]
Description=Meat Marine API
After=network-online.target postgresql.service
Wants=network-online.target

[Service]
Type=simple
User=$APP_USER
WorkingDirectory=$BACKEND_DIR
Environment=NODE_ENV=production
ExecStart=$NODE_BIN dist/index.js
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable "$SERVICE" >/dev/null
systemctl restart "$SERVICE"
API_OK=no
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:$API_PORT/health" >/dev/null 2>&1; then API_OK=yes; break; fi
  sleep 1
done
if [[ $API_OK == yes ]]; then
  ok "API is running"
else
  warn "The API did not start. Last log lines:"
  journalctl -u "$SERVICE" -n 25 --no-pager || true
fi

# ── nginx (public web server in front of the API) ────────────────────────────
say "Configuring nginx"
cat > /etc/nginx/sites-available/meat-marine <<EOF
# Meat Marine API (created by deploy/ec2-setup.sh)
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN:-_};

    client_max_body_size 2m;

    location / {
        proxy_pass http://127.0.0.1:$API_PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
    }
}
EOF
ln -sf /etc/nginx/sites-available/meat-marine /etc/nginx/sites-enabled/meat-marine
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable nginx >/dev/null
systemctl reload nginx || systemctl restart nginx
ok "nginx forwards web traffic to the API"

say "Firewall"
ufw allow OpenSSH >/dev/null
ufw allow 'Nginx Full' >/dev/null
ufw --force enable >/dev/null
ok "Only SSH (22), HTTP (80) and HTTPS (443) are open"

# ── HTTPS certificate ────────────────────────────────────────────────────────
TOKEN=$(curl -fsS -m 3 -X PUT http://169.254.169.254/latest/api/token -H 'X-aws-ec2-metadata-token-ttl-seconds: 60' 2>/dev/null || true)
PUBLIC_IP=$(curl -fsS -m 3 ${TOKEN:+-H "X-aws-ec2-metadata-token: $TOKEN"} http://169.254.169.254/latest/meta-data/public-ipv4 2>/dev/null || true)
BASE_URL="http://${PUBLIC_IP:-<server-ip>}"
if [[ -n $DOMAIN ]]; then
  say "HTTPS certificate for $DOMAIN"
  DNS_IP=$(getent ahostsv4 "$DOMAIN" | awk 'NR==1 {print $1}' || true)
  if [[ -z $DNS_IP ]]; then
    warn "$DOMAIN does not exist in DNS yet. Add an A record → ${PUBLIC_IP:-the server IP}, wait a few minutes and run this setup again."
  elif [[ -n $PUBLIC_IP && $DNS_IP != "$PUBLIC_IP" ]]; then
    warn "$DOMAIN points to $DNS_IP but this server is $PUBLIC_IP. Fix the A record, wait a few minutes and run this setup again."
  elif [[ -z $CERTBOT_EMAIL ]]; then
    warn "No email given – run the setup again to get the HTTPS certificate."
  elif certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$CERTBOT_EMAIL" --redirect --keep-until-expiring; then
    BASE_URL="https://$DOMAIN"
    ok "HTTPS is on (renews automatically)"
  else
    warn "Could not get the certificate. Check that ports 80/443 are open in the EC2 security group, then run the setup again."
  fi
fi

# ── summary ──────────────────────────────────────────────────────────────────
OTP_MODE=$(env_get OTP_PROVIDER)
OTP_NOTE=''
if [[ $OTP_MODE == console ]]; then OTP_NOTE=" (test mode – see OTPs with: sudo journalctl -u $SERVICE -f | grep OTP)"; fi
cat <<EOF

────────────────────────────────────────────────────────────────────────
 Meat Marine API – setup finished
────────────────────────────────────────────────────────────────────────
 API address     : $BASE_URL
 Health check    : $BASE_URL/health   (open it in a browser)
 Admin panel     : $BASE_URL/admin    (log in with the owner's mobile number)
 Mobile app      : set EXPO_PUBLIC_API_URL=$BASE_URL in mobile/.env
 Razorpay webhook: $BASE_URL/api/v1/payments/webhook
                   secret → sudo grep RAZORPAY_WEBHOOK_SECRET $ENV_FILE
 OTP mode        : $OTP_MODE$OTP_NOTE

 Logs            : sudo journalctl -u $SERVICE -f
 Restart         : sudo systemctl restart $SERVICE
 Update the code : bash deploy/update.sh
 Settings file   : $ENV_FILE
────────────────────────────────────────────────────────────────────────
EOF

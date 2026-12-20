#!/usr/bin/env bash
# Ship the app to the box behind logans-sub.com and restart it.
# Usage: ./deploy/deploy.sh   (or: npm run deploy)
set -euo pipefail

HOST="${DEPLOY_HOST:-actuallyHostThemAll}"
APP_DIR=/var/www/LogansSub/current

cd "$(dirname "$0")/.."

scp -q deploy/logans-sub.service "$HOST:/etc/systemd/system/logans-sub.service"
scp -q deploy/logans-sub.com.nginx "$HOST:/tmp/logans-sub.com.nginx"
ssh "$HOST" "set -e
  VHOST=/etc/nginx/sites-available/logans-sub.com
  cp -p \$VHOST /tmp/logans-sub.com.nginx.prev
  install -m 644 /tmp/logans-sub.com.nginx \$VHOST
  if nginx -t 2>/dev/null; then
    systemctl reload nginx
  else
    cp -p /tmp/logans-sub.com.nginx.prev \$VHOST
    echo 'nginx rejected deploy/logans-sub.com.nginx; kept the previous vhost' >&2
    exit 1
  fi"

rsync -az --delete \
  server.js package.json package-lock.json LICENSE views public \
  "$HOST:$APP_DIR/"

ssh "$HOST" "set -e
  cd $APP_DIR
  npm ci --omit=dev --no-audit --no-fund --loglevel=error
  chown -R loganssub:loganssub $APP_DIR
  systemctl daemon-reload
  systemctl restart logans-sub
  for i in \$(seq 1 15); do
    curl -fsS http://127.0.0.1:4080/health >/dev/null 2>&1 && echo 'logans-sub is up' && exit 0
    sleep 1
  done
  echo 'logans-sub failed its health check' >&2
  journalctl -u logans-sub -n 30 --no-pager >&2
  exit 1"

echo "Live at https://logans-sub.com"

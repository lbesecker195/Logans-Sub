#!/usr/bin/env bash
# Connect a Stripe account to logans-sub.com. Run it on your own machine, after a deploy:
#
#   npm run stripe
#
# It asks for a secret key without showing it, saves it on the server in /etc/logans-sub.env
# (readable by root only), restarts the site, turns on Stripe's customer portal and checks that a
# checkout and the portal both open. The key is never printed, put on a command line or saved on
# this machine.
#
# Start with a test key (sk_test_...), then run it again with a live key (sk_live_...).
# A restricted key (rk_...) works if it can write Checkout Sessions and the Customer portal.
set -euo pipefail

HOST="${DEPLOY_HOST:-actuallyHostThemAll}"

printf 'Stripe secret key (sk_test_... or sk_live_...): '
IFS= read -rs key
echo
if [[ ! $key =~ ^(sk|rk)_(test|live)_[A-Za-z0-9]+$ ]]; then
  echo "That doesn't look like a Stripe secret key. Nothing was changed." >&2
  exit 1
fi
mode=${BASH_REMATCH[2]}

# The key travels on stdin, never as an argument, where other users could see it.
printf 'STRIPE_SECRET_KEY=%s\n' "$key" | ssh "$HOST" 'set -e
  umask 077
  cat > /etc/logans-sub.env.new
  chmod 600 /etc/logans-sub.env.new
  mv /etc/logans-sub.env.new /etc/logans-sub.env
  systemctl restart logans-sub
  for i in $(seq 1 15); do
    curl -fsS http://127.0.0.1:4080/health >/dev/null 2>&1 && break
    sleep 1
  done
  opens() {
    to=$(curl -sS -o /dev/null -w "%{redirect_url}" "http://127.0.0.1:4080$1")
    case "$to" in
      "$2"*) ;;
      *) echo "The key was saved, but $1 did not open:" >&2
         journalctl -u logans-sub -n 5 --no-pager -o cat >&2
         exit 1 ;;
    esac
  }
  opens /checkout/monthly https://checkout.stripe.com/
  opens /manage https://billing.stripe.com/'

echo "Checkout and the customer portal both work, using your Stripe $mode key."

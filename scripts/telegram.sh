#!/bin/sh
# Thin Telegram Bot API client for the VPS maintenance scripts.
#
# Sourced, not executed: `. scripts/telegram.sh`. Credentials are read from
# the app's encrypted integration_settings row; no second secret file needed.
#
# Telegram caps bot uploads at 50 MB. The archive is ~3 MB today; if uploads grow
# past that, switch to a local Bot API server or object storage instead of
# raising this limit.
set -eu

script_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
deploy_dir=${DEPLOY_DIR:-/opt/ppob}
telegram_env=${TELEGRAM_ENV_FILE:-$deploy_dir/.env}
if [ -f "$telegram_env" ]; then
  set -a
  . "$telegram_env"
  set +a
fi

telegram_url=${TELEGRAM_INTERNAL_URL:-http://127.0.0.1:3000/api/internal/telegram}
telegram_url=${telegram_url%/}
telegram_status_url=${telegram_url%/api/internal/telegram}
telegram_url=$telegram_status_url/api/internal/telegram
telegram_secret=${PAYMENT_RECONCILER_SECRET:-}
if [ -z "$telegram_secret" ] && [ -f "$deploy_dir/.env" ]; then
  telegram_secret=$(sed -n 's/^PAYMENT_RECONCILER_SECRET=//p' "$deploy_dir/.env" | tail -n 1)
fi

telegram_ready() {
  [ -n "$telegram_secret" ] || return 1
  curl -fsS --max-time 10 -H "Authorization: Bearer $telegram_secret" \
    "$telegram_status_url/api/internal/telegram" | grep -q '"configured":true'
}

telegram_send_message() {
  response=$(curl -fsS --max-time 60 --retry 2 --retry-delay 3 \
    -H "Authorization: Bearer $telegram_secret" \
    -F kind=message -F "text=$1" "$telegram_status_url/api/internal/telegram") || return 1
  printf '%s' "$response" | sed -n 's/.*"messageId":\([0-9]*\).*/\1/p'
}

telegram_send_document() {
  response=$(curl -fsS --max-time 60 --retry 2 --retry-delay 3 \
    -H "Authorization: Bearer $telegram_secret" \
    -F kind=document -F "caption=$2" -F "document=@$1" \
    "$telegram_status_url/api/internal/telegram") || return 1
  printf '%s' "$response" | sed -n 's/.*"messageId":\([0-9]*\).*/\1/p'
}

# Escape text for parse_mode=HTML. Only the three characters Telegram parses.
telegram_escape() {
  printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'
}

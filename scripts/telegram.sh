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

# Reads one KEY from the app .env by name. The file must never be sourced: its
# values are not shell literals, so a value with a space
# (PPOB_SITE_ADDRESS=angkasapay.store, www.angkasapay.store) is parsed as a
# command and aborts the script before any work happens.
app_env_value() {
  [ -f "$telegram_env" ] || return 0
  sed -n "s/^$1=//p" "$telegram_env" | tail -n 1
}

telegram_url=${TELEGRAM_INTERNAL_URL:-$(app_env_value TELEGRAM_INTERNAL_URL)}
telegram_url=${telegram_url:-http://127.0.0.1:3000/api/internal/telegram}
telegram_url=${telegram_url%/}
telegram_status_url=${telegram_url%/api/internal/telegram}
telegram_url=$telegram_status_url/api/internal/telegram
telegram_secret=${PAYMENT_RECONCILER_SECRET:-$(app_env_value PAYMENT_RECONCILER_SECRET)}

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

# Removes the message so retention is real, not just a local bookkeeping list.
telegram_delete_message() {
  curl -fsS --max-time 30 --retry 2 --retry-delay 3 \
    -H "Authorization: Bearer $telegram_secret" \
    -F kind=delete -F "messageId=$1" "$telegram_status_url/api/internal/telegram" \
    > /dev/null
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

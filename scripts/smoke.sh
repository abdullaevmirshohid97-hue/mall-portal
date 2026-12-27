#!/usr/bin/env bash
# Smoke test after a deploy (Stage 7 E; docs/DEPLOY.md "Deploydan keyingi tekshiruv").
# Read-only: it changes nothing on the server.
#   scripts/smoke.sh https://poytaxt.uz [expected-version]
# Local (next start on :3000):  scripts/smoke.sh http://localhost:3000
# Hosts are derived from the site URL: admin.<host>, kabinet.<host>, ekran.<host>.
# Behind the production proxy, also set PROXY=1 to check that /api/internal is closed.
set -uo pipefail

site="${1:?usage: smoke.sh <site-url> [expected-version]}"
site="${site%/}"
want="${2:-}"
scheme="${site%%://*}"
host="${site#*://}"
sub() { echo "$scheme://$1.$host"; }
admin="$(sub admin)"; cabinet="$(sub kabinet)"; ekran="$(sub ekran)"

fail=0
check() { # name, expected, actual
  if [[ "$3" == "$2" ]]; then printf '  ok    %-44s %s\n' "$1" "$3"
  else printf '  FAIL  %-44s want %s, got %s\n' "$1" "$2" "$3"; fail=1; fi
}
code() { curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$@"; }
body() { curl -s --max-time 20 "$@"; }
# Payme always answers HTTP 200 (JSON-RPC); without the store's key the answer is
# error -32504. With PAYME_ALLOWED_IPS set, a non-Payme caller gets 404 instead.
payme_refused() { # url
  local out status
  out="$(curl -s --max-time 20 -w '\n%{http_code}' -X POST -H 'Content-Type: application/json' \
    --data '{"id":1,"method":"CheckPerformTransaction","params":{}}' "$1")"
  status="${out##*$'\n'}"; out="${out%$'\n'*}"
  if [[ "$status" == 404 || ( "$status" == 200 && "$out" == *'"code":-32504'* ) ]]; then echo refused
  else echo "$status ${out:0:80}"; fi
}
# Click answers HTTP 200 with error -1 (bad signature); with CLICK_ALLOWED_IPS set, 404.
click_refused() { # url
  local out status
  out="$(curl -s --max-time 20 -w '\n%{http_code}' -X POST --data 'action=0&click_trans_id=1&merchant_trans_id=x&amount=1000&sign_string=wrong' "$1")"
  status="${out##*$'\n'}"; out="${out%$'\n'*}"
  if [[ "$status" == 404 || ( "$status" == 200 && "$out" == *'"error":-'* ) ]]; then echo refused
  else echo "$status ${out:0:80}"; fi
}
random_uuid() { cat /proc/sys/kernel/random/uuid 2>/dev/null || echo 7d1f0c52-3b0e-4c0a-9a51-2f6b8f0e4d11; }

echo "smoke: $site"
health="$(body "$site/health")"
check "/health status" ok "$(sed -n 's/.*"status":"\([a-z]*\)".*/\1/p' <<<"$health")"
check "/health db" ok "$(sed -n 's/.*"db":"\([a-z]*\)".*/\1/p' <<<"$health")"
[[ -n "$want" ]] && check "/health version" "$want" "$(sed -n 's/.*"version":"\([0-9.]*\)".*/\1/p' <<<"$health")"

check "site home /uz" 200 "$(code "$site/uz")"
check "site directory /uz/stores" 200 "$(code "$site/uz/stores")"
check "site map /uz/map" 200 "$(code "$site/uz/map")"
check "site promotions /uz/promotions" 200 "$(code "$site/uz/promotions")"
check "site cart /uz/cart" 200 "$(code "$site/uz/cart")"
check "customer login /uz/login" 200 "$(code "$site/uz/login")"
# No "| grep -q" here: it stops reading early, curl then fails and pipefail says "no".
check "customer orders without session -> login" yes "$([[ "$(body "$site/uz/orders")" == *'login?next'* ]] && echo yes || echo no)"
check "no locale -> redirect" 307 "$(code "$site/")"
check "robots.txt has Sitemap" 1 "$(body "$site/robots.txt" | grep -c '^Sitemap:')"
check "sitemap.xml" 200 "$(code "$site/sitemap.xml")"
check "analytics beacon refuses other sites" 403 "$(code -X POST -H 'Origin: https://example.com' --data '{}' "$site/api/e")"

check "admin without session -> login" 307 "$(code "$admin/uz")"
check "admin login page" 200 "$(code "$admin/uz/login")"
check "admin robots closed" 1 "$(body "$admin/robots.txt" | grep -c '^Disallow: /$')"
check "admin has no sitemap" 404 "$(code "$admin/sitemap.xml")"
check "cabinet without session -> login" 307 "$(code "$cabinet/uz")"
check "cabinet sales export without session" 404 "$(code "$cabinet/api/cabinet/sales-export")"
check "screen state without device" 401 "$(code "$ekran/api/screen/state")"
check "payme webhook, unknown store, no key" refused "$(payme_refused "$site/api/pay/payme/$(random_uuid)")"
check "click webhook, unknown store, bad signature" refused "$(click_refused "$site/api/pay/click/$(random_uuid)")"
if [[ "${PROXY:-0}" == 1 ]]; then
  check "proxy closes /api/internal" 404 "$(code "$site/api/internal/bot/promotions?tg=1")"
else
  check "bot API without token" 401 "$(code "$site/api/internal/bot/promotions?tg=1")"
fi

if [[ $fail -eq 0 ]]; then echo "smoke: all checks passed"; else echo "smoke: FAILED"; fi
exit $fail

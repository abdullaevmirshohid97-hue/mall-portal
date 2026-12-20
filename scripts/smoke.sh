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

echo "smoke: $site"
health="$(body "$site/health")"
check "/health status" ok "$(sed -n 's/.*"status":"\([a-z]*\)".*/\1/p' <<<"$health")"
check "/health db" ok "$(sed -n 's/.*"db":"\([a-z]*\)".*/\1/p' <<<"$health")"
[[ -n "$want" ]] && check "/health version" "$want" "$(sed -n 's/.*"version":"\([0-9.]*\)".*/\1/p' <<<"$health")"

check "site home /uz" 200 "$(code "$site/uz")"
check "site directory /uz/stores" 200 "$(code "$site/uz/stores")"
check "site map /uz/map" 200 "$(code "$site/uz/map")"
check "site promotions /uz/promotions" 200 "$(code "$site/uz/promotions")"
check "no locale -> redirect" 307 "$(code "$site/")"
check "robots.txt has Sitemap" 1 "$(body "$site/robots.txt" | grep -c '^Sitemap:')"
check "sitemap.xml" 200 "$(code "$site/sitemap.xml")"
check "analytics beacon refuses other sites" 403 "$(code -X POST -H 'Origin: https://example.com' --data '{}' "$site/api/e")"

check "admin without session -> login" 307 "$(code "$admin/uz")"
check "admin login page" 200 "$(code "$admin/uz/login")"
check "admin robots closed" 1 "$(body "$admin/robots.txt" | grep -c '^Disallow: /$')"
check "admin has no sitemap" 404 "$(code "$admin/sitemap.xml")"
check "cabinet without session -> login" 307 "$(code "$cabinet/uz")"
check "screen state without device" 401 "$(code "$ekran/api/screen/state")"
if [[ "${PROXY:-0}" == 1 ]]; then
  check "proxy closes /api/internal" 404 "$(code "$site/api/internal/bot/promotions?tg=1")"
else
  check "bot API without token" 401 "$(code "$site/api/internal/bot/promotions?tg=1")"
fi

if [[ $fail -eq 0 ]]; then echo "smoke: all checks passed"; else echo "smoke: FAILED"; fi
exit $fail

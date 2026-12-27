#!/usr/bin/env bash
# Adds the five mall.karopka.uz hosts to the server's own Caddy (/etc/caddy/Caddyfile).
# Caddy runs with "admin off", so it cannot reload: it has to restart (a few seconds).
# If the new config is wrong or Caddy does not come up, the old file is put back.
set -euo pipefail
main=/etc/caddy/Caddyfile; line="import /etc/caddy/poytaxt.caddy"
install -m 644 /dev/stdin /etc/caddy/poytaxt.caddy <<'X'
mall.karopka.uz, admin.mall.karopka.uz, kabinet.mall.karopka.uz, ekran.mall.karopka.uz, bot.mall.karopka.uz {
	reverse_proxy 127.0.0.1:8088
}
X
if grep -qxF "$line" "$main"; then echo "already added"; exit 0; fi
new=$(mktemp /etc/caddy/Caddyfile.new-XXXXXX); trap 'rm -f "$new"' EXIT
cat "$main" > "$new"; printf '\n%s\n' "$line" >> "$new"; chmod 644 "$new"
runuser -u caddy -- caddy validate --adapter caddyfile --config "$new" >/dev/null 2>&1 || { echo "config is not valid, nothing changed"; exit 1; }
[ "${1:-}" = "--check" ] && { echo "check ok, nothing changed"; exit 0; }
bak="$main.bak-poytaxt-$(date +%Y%m%d-%H%M%S)"; cp -p "$main" "$bak"
cat "$new" > "$main"
if systemctl restart caddy && sleep 4 && systemctl is-active -q caddy; then echo "done; old file: $bak"
else cat "$bak" > "$main"; systemctl restart caddy; echo "Caddy did not start, the old file is back"; exit 1; fi

#!/usr/bin/env bash
# Checks who the app thinks a visitor is, with the real compose files and real
# containers (only the web app is replaced by an echo). Run after any change to the
# proxy files; CI runs it too. Needs Docker only; removes everything it made.
#   infra/prod/test-shared-proxy.sh
set -euo pipefail
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
id="tsp$$"
img=caddy:2.10-alpine
tmp=".tsp-$$"
mkdir "$tmp"
fail=0
check() { # name, expected, actual
  if [[ "$3" == "$2" ]]; then echo "  ok    $1: $3"; else echo "  FAIL  $1: want '$2', got '$3'"; fail=1; fi
}
cat > "$tmp/env" <<E
DOMAIN=mall.test
ACME_EMAIL=x@example.com
TAG=x
POSTGRES_PASSWORD=x
DB_MIGRATOR_PASSWORD=x
DB_APP_PASSWORD=x
BACKUP_AGE_RECIPIENT=x
PROXY_BIND=127.0.0.1:18088
EDGE_SUBNET=172.31.98.0/24
EDGE_GATEWAY=172.31.98.1
FRONT_NETWORK=${id}_front
FRONT_SUBNET=172.31.99.0/24
FRONT_RANGE=172.31.99.128/25
OUTER_PROXY_IP=172.31.99.2
E
printf ':3000 {\n respond "ip={header.X-Real-IP}"\n}\n' > "$tmp/web"
printf ':80 {\n reverse_proxy http://poytaxt-proxy:80\n}\n' > "$tmp/outer"
cat > "$tmp/test.yml" <<E
services:
  web:
    image: $img
    env_file: !reset []
    volumes: !override ["./$tmp/web:/etc/caddy/Caddyfile:ro"]
    healthcheck: { test: ["CMD", "wget", "-qO-", "http://127.0.0.1:3000/"], interval: 1s, retries: 20 }
E
base="-f docker-compose.yml -f docker-compose.shared.yml"
dc() { docker compose -p "$id" --env-file "$tmp/env" "$@"; }
down() { # shellcheck disable=SC2086
  dc $base -f docker-compose.shared-docker.yml -f "$tmp/test.yml" down -v --remove-orphans >/dev/null 2>&1 || true; }
clean() {
  docker rm -f "$id-outer" >/dev/null 2>&1 || true
  down
  docker network rm "${id}_others" >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap clean EXIT
ask() { curl -s --max-time 10 -H 'Host: mall.test' "$@" http://127.0.0.1:18088/ | cut -c1-60; }

echo "1. The outer proxy runs on the host"
# shellcheck disable=SC2086
dc $base -f "$tmp/test.yml" up -d --no-deps web proxy >"$tmp/log" 2>&1 || { cat "$tmp/log"; exit 1; }
sleep 4
check "a visitor" "ip=203.0.113.9" "$(ask -H 'X-Forwarded-For: 203.0.113.9')"
check "a visitor who forges" "ip=203.0.113.9" "$(ask -H 'X-Forwarded-For: 6.6.6.6, 203.0.113.9' -H 'X-Real-IP: 6.6.6.6')"
check "the proxy names nobody" "Proxy setup" "$(ask | cut -c1-11)"
check "the proxy names a Docker address" "Proxy setup" "$(ask -H 'X-Forwarded-For: 6.6.6.6, 172.17.0.1' | cut -c1-11)"
down

echo "2. The outer proxy runs in Docker, in a network of its own"
docker network create --subnet 172.31.97.0/24 "${id}_others" >/dev/null
echo "REFUSED_CLIENTS=192.0.2.0/24" >> "$tmp/env" # the visitors below are containers
# shellcheck disable=SC2086
dc $base -f docker-compose.shared-docker.yml -f "$tmp/test.yml" up -d --no-deps web proxy >"$tmp/log" 2>&1 || { cat "$tmp/log"; exit 1; }
docker run -d --name "$id-outer" --network "${id}_others" --network-alias outer -v "$PWD/$tmp/outer:/etc/caddy/Caddyfile:ro" $img >/dev/null
visit() { docker run --rm --network "${id}_others" --ip "$1" $img sh -c "wget -qO- -T 8 --header 'Host: mall.test' --header 'X-Forwarded-For: 6.6.6.6' http://outer/ 2>&1" | tail -1 | cut -c1-60; }
sleep 3
check "not connected yet: closed, not shared" "no" "$(visit 172.31.97.11 | grep -q '^ip=' && echo yes || echo no)"
docker network connect "${id}_front" "$id-outer"
sleep 2
check "connected without the fixed address: closed, not shared" "no" "$(visit 172.31.97.11 | grep -q '^ip=' && echo yes || echo no)"
docker network disconnect "${id}_front" "$id-outer"
docker network connect --ip 172.31.99.2 "${id}_front" "$id-outer"
# The outer proxy may hold a dead connection from before the reconnect: let it notice.
for _ in 1 2 3 4 5; do visit 172.31.97.10 | grep -q '^ip=' && break; sleep 2; done
check "first visitor" "ip=172.31.97.11" "$(visit 172.31.97.11)"
check "second visitor has their own address" "ip=172.31.97.12" "$(visit 172.31.97.12)"
check "another container in front cannot forge" "no" "$(docker run --rm --network "${id}_front" $img sh -c "wget -qO- -T 8 --header 'Host: mall.test' --header 'X-Forwarded-For: 9.9.9.9' http://poytaxt-proxy/ 2>&1" | grep -q 'ip=' && echo yes || echo no)"
[[ $fail -eq 0 ]] && echo "shared proxy: all checks passed" || echo "shared proxy: FAILED"
exit $fail

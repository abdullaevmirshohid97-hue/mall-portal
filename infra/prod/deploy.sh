#!/usr/bin/env bash
# Puts a released version on the server. Run it ON THE SERVER, as root:
#
#   cd /opt/mall-portal/infra/prod
#   bash deploy.sh 1.4.2        put version 1.4.2 (git tag v1.4.2) on the server
#   bash deploy.sh rollback     go back to the version before the last deploy
#   bash deploy.sh status       what runs now
#   bash deploy.sh clean        delete old versions (also done after every deploy)
#
# The map of a deploy: 1 check -> 2 code -> 3 images -> 4 backup -> 5 database -> 6 start -> 7 health.
# After a good deploy the images of the 3 newest versions stay, older ones are deleted.
# Until step 6 the old version keeps serving. If step 7 fails, it comes back by itself.
# First install on a new server: docs/DEPLOY.md, "Aniq xarita".
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
builder=poytaxt
step() { printf '\n== %s\n' "$*"; }
die() { printf '\nSTOP: %s\n' "$*" >&2; exit 1; }
dc() { docker compose --env-file .env "$@" </dev/null; }
env_get() { sed -n "s/^$1=//p" .env | tail -1; }
set_tag() { sed -i "s/^TAG=.*/TAG=$1/" .env; }
has_image() { docker image inspect "$1" >/dev/null 2>&1; }

services() { # the bot starts only when it has a token
  printf 'web proxy backup'
  if grep -qE '^BOT_TOKEN=.+' bot.env 2>/dev/null; then printf ' bot'; fi
}

health() { # asks the web container itself, so it works behind any outer proxy
  dc exec -T web wget -qO- http://127.0.0.1:3000/health 2>/dev/null || true
}
healthy() { # version
  local i out
  for i in $(seq 30); do
    out="$(health)"
    if [[ "$out" == *'"status":"ok"'* && "$out" == *"\"version\":\"$1\""* ]]; then echo "$out"; return 0; fi
    sleep 3
  done
  echo "last answer: ${out:-none}"; return 1
}

start() { # version
  set_tag "$1"
  # shellcheck disable=SC2046
  dc up -d $(services) && healthy "$1"
}

build() { # version
  local v="$1" b
  if ! docker buildx inspect "$builder" >/dev/null 2>&1; then
    # Capped, so that building does not slow down other projects on the server.
    docker buildx create --name "$builder" --driver docker-container \
      --driver-opt memory=1700m,memory-swap=2900m,cpu-period=100000,cpu-quota=60000,cpu-shares=128 >/dev/null
  fi
  b="docker buildx --builder $builder build --load --quiet"
  has_image "poytaxt-backup:$v"    || $b -t "poytaxt-backup:$v" infra/prod/backup
  has_image "poytaxt-bot:$v"       || $b -t "poytaxt-bot:$v" bot
  has_image "poytaxt-web-tools:$v" || $b -f web/Dockerfile --target tools -t "poytaxt-web-tools:$v" .
  has_image "poytaxt-web:$v"       || $b -f web/Dockerfile --target run -t "poytaxt-web:$v" .
  docker stop "buildx_buildkit_${builder}0" >/dev/null 2>&1 || true
}

old_versions() { # versions to delete: all but the 3 newest, the running one and the way back
  local keep
  keep="$(env_get TAG) $(cat .previous-version 2>/dev/null || true)"
  docker images --format '{{.Repository}}:{{.Tag}}' \
    | sed -nE 's/^poytaxt-(web|web-tools|bot|backup):([0-9]+\.[0-9]+\.[0-9]+)$/\2/p' \
    | sort -Vru | tail -n +4 \
    | while read -r v; do [[ " $keep " == *" $v "* ]] || echo "$v"; done
}

clean() { # only our own images and our own builder's cache, never `docker system prune`
  local v name
  for v in $(old_versions); do
    echo "delete version $v"
    for name in web web-tools bot backup; do
      if has_image "poytaxt-$name:$v"; then docker rmi "poytaxt-$name:$v" >/dev/null || echo "poytaxt-$name:$v stays"; fi
    done
  done
  if docker buildx inspect --bootstrap "$builder" >/dev/null 2>&1; then
    docker buildx prune --builder "$builder" --force --max-used-space 2gb 2>/dev/null | tail -1 || echo "build cache stays"
    docker stop "buildx_buildkit_${builder}0" >/dev/null 2>&1 || true
  fi
  df -h --output=avail / | tail -1 | sed 's/^ */free disk: /'
}

deploy() { # version
  local v="${1#v}" old free in_tag
  [[ "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "a version looks like 1.4.2"

  step "1/7 Check"
  docker compose version >/dev/null 2>&1 || die "no 'docker compose': apt-get install -y docker-compose-v2 docker-buildx"
  docker buildx version >/dev/null 2>&1 || die "no 'docker buildx': apt-get install -y docker-buildx"
  for f in web.env tools.env bot.env; do [[ -f "$f" ]] || die "$f is missing (docs/DEPLOY.md)"; done
  dc config -q || die ".env is not complete"
  free="$(df --output=avail -BG / | tail -1 | tr -dc 0-9)"
  [[ "$free" -ge 8 ]] || die "only ${free} GB free, 8 needed. Try: bash deploy.sh clean"
  old="$(env_get TAG)"
  echo "now: $old, new: $v, free disk: ${free} GB"

  step "2/7 Code (git tag v$v)"
  cd "$here/../.."
  git fetch --quiet --tags origin
  git rev-parse -q --verify "refs/tags/v$v" >/dev/null || die "there is no tag v$v"
  in_tag="$(git show "v$v:VERSION" | tr -d '[:space:]')"
  [[ "$in_tag" == "$v" ]] || die "tag v$v holds version $in_tag: raise VERSION first, then tag (a pushed tag is not moved: take the next number)"
  [[ -z "$(git status --porcelain --untracked-files=no)" ]] || die "somebody edited files on the server: git status"
  git checkout --quiet "v$v"

  step "3/7 Images (the first time about 10 minutes)"
  build "$v"

  cd "$here"
  step "4/7 Backup of the database"
  if [[ -n "$(dc ps -q --status running backup)" ]]; then dc exec -T backup backup.sh
  elif [[ -n "$(dc ps -q --status running db)" ]]; then die "the backup service does not run: docker compose --env-file .env up -d backup"
  else echo "the database does not run yet: nothing to back up"; fi

  step "5/7 Database"
  dc up -d db
  TAG="$v" dc run --rm -T tools || die "migration failed; version $old still runs"

  step "6/7 Start, 7/7 Health"
  if start "$v"; then
    if [[ "$old" != "$v" ]]; then echo "$old" > .previous-version; fi
    step "Clean up"
    clean || echo "clean-up did not finish; the site is fine, try: bash deploy.sh clean"
    step "DONE: $v runs. From your computer: PROXY=1 bash scripts/smoke.sh https://$(env_get DOMAIN) $v"
    return
  fi
  dc logs --tail 30 web || true
  [[ "$old" != "$v" ]] || die "$v is not healthy, see the log above"
  step "Not healthy: going back to $old"
  if start "$old"; then die "$v did not start, $old is back"; fi
  die "$old did not start either: docker compose --env-file .env logs web"
}

rollback() {
  local now to
  [[ -s .previous-version ]] || die "no earlier version is known"
  now="$(env_get TAG)"; to="$(cat .previous-version)"
  has_image "poytaxt-web:$to" || die "the image of $to was deleted"
  step "Back from $now to $to (the database stays: migrations only add)"
  start "$to" || die "$to is not healthy: docker compose --env-file .env logs web"
  echo "$now" > .previous-version
  step "DONE: $to runs"
}

main() {
  cd "$here"
  [[ -f .env ]] || die "no .env here: this is a first install, see docs/DEPLOY.md, \"Aniq xarita\""
  exec 9>.deploy.lock; flock -n 9 || die "another deploy is running"
  case "${1:-}" in
    status) echo "version: $(env_get TAG)"; dc ps; health; echo ;;
    rollback) rollback ;;
    clean) clean ;;
    ""|-h|--help|help) sed -n '2,13p' "${BASH_SOURCE[0]}" ;;
    *) deploy "$1" ;;
  esac
}
# One line, read whole before it runs: the checkout in step 2 may replace this file.
main "$@"; exit

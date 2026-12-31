#!/usr/bin/env bash
# Checks which versions deploy.sh deletes, with a pretend `docker` (nothing real is touched).
# Protects the way back: the running and the previous version must never be deleted.
set -euo pipefail
src="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
t="$(mktemp -d)"; trap 'rm -rf "$t"' EXIT
mkdir "$t/bin"; cp "$src/deploy.sh" "$t/"
cat > "$t/bin/docker" <<'X'
#!/usr/bin/env bash
echo "$*" >> "$LOG"
case "$1" in
  images) cat "$IMAGES" ;;
  image) grep -qxF "$3" "$IMAGES" ;;
  rmi) [[ "$2" != "${BUSY:-}" ]] ;;
esac
X
chmod +x "$t/bin/docker"
export LOG="$t/log" IMAGES="$t/images"
fail=0
run() { # name, running, previous, versions, expected deletions
  local v n got
  : > "$LOG"; : > "$IMAGES"; echo "TAG=$2" > "$t/.env"
  if [[ -n "$3" ]]; then echo "$3" > "$t/.previous-version"; else rm -f "$t/.previous-version"; fi
  for v in $4; do for n in web web-tools bot backup; do echo "poytaxt-$n:$v" >> "$IMAGES"; done; done
  printf '%s\n' postgres:16-alpine other-app:0.0.1 poytaxt-web:test my-poytaxt-web:0.0.1 >> "$IMAGES"
  if ! PATH="$t/bin:$PATH" bash "$t/deploy.sh" clean > "$t/out" 2>&1; then echo "  FAIL  $1: exit code"; cat "$t/out"; fail=1; fi
  got="$(sed -n 's/^rmi //p' "$LOG" | sed -E 's/^poytaxt-(web|web-tools|bot|backup):([0-9.]+)$/\2/' | sort -Vu | xargs)"
  if [[ "$got" == "$5" ]]; then echo "  ok    $1"; else echo "  FAIL  $1: want [$5], got [$got]"; fail=1; fi
}
run "two versions: nothing to delete"         1.4.2  1.4.1 "1.4.1 1.4.2"                    ""
run "the 3 newest stay"                       1.4.5  1.4.4 "1.4.1 1.4.2 1.4.3 1.4.4 1.4.5"  "1.4.1 1.4.2"
run "1.4.10 is newer than 1.4.9"              1.4.10 1.4.9 "1.4.7 1.4.8 1.4.9 1.4.10"       "1.4.7"
run "after a rollback the running one stays"  1.4.1  1.4.5 "1.4.1 1.4.2 1.4.3 1.4.4 1.4.5"  "1.4.2"
run "an old way back stays"                   1.4.5  1.4.1 "1.4.1 1.4.2 1.4.3 1.4.4 1.4.5"  "1.4.2"
BUSY=poytaxt-web:1.4.1 run "an image in use does not stop it" 1.4.5 "" "1.4.1 1.4.3 1.4.4 1.4.5" "1.4.1"
if grep -qE 'system prune|image prune|volume' "$LOG"; then echo "  FAIL  touched things that are not ours"; fail=1; fi

# A tag put on a commit whose VERSION was not raised must stop before the long build.
unset GIT_DIR GIT_WORK_TREE
r="$t/repo"; mkdir -p "$r/infra/prod"; cp "$src/deploy.sh" "$r/infra/prod/"; echo 1.4.2 > "$r/VERSION"
g() { git -C "$r" -c user.name=t -c user.email=t@example.invalid "$@"; }
g init -q; g add -A; g commit -qm x; g tag v1.4.2; g tag v1.4.3; g remote add origin "$r"
echo TAG=1.4.1 > "$r/infra/prod/.env"; touch "$r/infra/prod/"{web,tools,bot}.env
: > "$LOG"
if PATH="$t/bin:$PATH" bash "$r/infra/prod/deploy.sh" 1.4.3 > "$t/out" 2>&1; then code=0; else code=$?; fi
if [[ $code != 0 ]] && grep -q "tag v1.4.3 holds version 1.4.2" "$t/out" && ! grep -q "buildx --builder" "$LOG" && grep -qx TAG=1.4.1 "$r/infra/prod/.env"
then echo "  ok    a tag with the wrong VERSION is refused before building"
else echo "  FAIL  a tag with the wrong VERSION"; cat "$t/out"; fail=1; fi
exit "$fail"

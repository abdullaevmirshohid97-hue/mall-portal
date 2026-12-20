#!/bin/sh
# One backup: the database (pg_dump custom format) and the media files, each
# encrypted with age to AGE_RECIPIENT. Old files are pruned only after this
# backup succeeded, and the newest 7 database backups are always kept, so a
# run of failed nights can never delete the last good copies.
# The audit log is in the dump, so every night keeps a copy of it too (S25).
set -eu
# A failing pg_dump inside a pipe must fail the whole backup (review H2).
set -o pipefail
: "${AGE_RECIPIENT:?AGE_RECIPIENT (age public key) is not set}"
dir="${BACKUP_DIR:-/backups}"
keep="${KEEP_DAYS:-14}"
min_bytes=4096
ts=$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p "$dir"

db="$dir/db-$ts.dump.age"
# A failed run leaves no half-written file behind.
trap 'rm -f "$db.part" "$dir/media-$ts.tar.age.part"' EXIT
pg_dump --format=custom --no-password | age -r "$AGE_RECIPIENT" -o "$db.part"
size=$(wc -c < "$db.part")
if [ "$size" -lt "$min_bytes" ]; then
  rm -f "$db.part"
  echo "backup: FAILED $ts db dump is only $size bytes" >&2
  exit 1
fi
mv "$db.part" "$db"

if [ -d /data/media ]; then
  media="$dir/media-$ts.tar.age"
  tar -C /data/media -cf - . | age -r "$AGE_RECIPIENT" -o "$media.part"
  mv "$media.part" "$media"
fi

# Prune: old files, but never one of the newest 7 database backups.
newest=$(find "$dir" -name 'db-*.dump.age' -type f | sort | tail -7)
find "$dir" -name '*.age' -type f -mtime +"$keep" | while read -r f; do
  case "$newest" in *"$f"*) continue ;; esac
  rm -f "$f"
done
find "$dir" -name '*.part' -type f -mmin +120 -delete
echo "backup: ok $ts db=$(du -h "$db" | cut -f1)"

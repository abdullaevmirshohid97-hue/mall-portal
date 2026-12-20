#!/bin/sh
# One backup: the database (pg_dump custom format) and the media files, each
# encrypted with age to AGE_RECIPIENT. Files older than KEEP_DAYS are removed.
# The audit log is in the dump, so every night keeps a copy of it too (S25).
set -eu
: "${AGE_RECIPIENT:?AGE_RECIPIENT (age public key) is not set}"
dir="${BACKUP_DIR:-/backups}"
keep="${KEEP_DAYS:-14}"
ts=$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p "$dir"

db="$dir/db-$ts.dump.age"
pg_dump --format=custom --no-password | age -r "$AGE_RECIPIENT" -o "$db.part"
mv "$db.part" "$db"

if [ -d /data/media ]; then
  media="$dir/media-$ts.tar.age"
  tar -C /data/media -cf - . | age -r "$AGE_RECIPIENT" -o "$media.part"
  mv "$media.part" "$media"
fi

find "$dir" -name '*.age' -type f -mtime +"$keep" -delete
find "$dir" -name '*.part' -type f -mmin +120 -delete
echo "backup: ok $ts db=$(du -h "$db" | cut -f1)"

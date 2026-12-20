#!/bin/sh
# Runs backup.sh once a day at BACKUP_AT (local time, TZ), forever.
set -eu
at="${BACKUP_AT:-03:30}"
echo "backup: daily at $at ($TZ)"
while :; do
  now=$(date +%s)
  next=$(date -d "$(date +%Y-%m-%d) $at" +%s 2>/dev/null || date -D "%Y-%m-%d %H:%M" -d "$(date +%Y-%m-%d) $at" +%s)
  [ "$next" -le "$now" ] && next=$((next + 86400))
  sleep $((next - now))
  backup.sh || echo "backup: FAILED at $(date -Iseconds)" >&2
done

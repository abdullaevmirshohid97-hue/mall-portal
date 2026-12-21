#!/bin/sh
# Runs backup.sh once a day at BACKUP_AT (local time, TZ), forever.
set -eu
at="${BACKUP_AT:-03:30}"
case "$at" in
  [01][0-9]:[0-5][0-9] | 2[0-3]:[0-5][0-9]) ;;
  *)
    echo "backup: BACKUP_AT must be HH:MM between 00:00 and 23:59, got '$at'" >&2
    exit 1
    ;;
esac
echo "backup: daily at $at (${TZ:-system time zone})"
while :; do
  now=$(date +%s)
  # GNU date first, then busybox date (-D gives the input format).
  next=$(date -d "$(date +%Y-%m-%d) $at" +%s 2>/dev/null ||
    date -D "%Y-%m-%d %H:%M" -d "$(date +%Y-%m-%d) $at" +%s 2>/dev/null) || next=""
  case "$next" in
    "" | *[!0-9]*)
      echo "backup: could not compute the next run time for '$at' (date failed)" >&2
      exit 1
      ;;
  esac
  [ "$next" -le "$now" ] && next=$((next + 86400))
  sleep $((next - now))
  backup.sh || echo "backup: FAILED at $(date -Iseconds)" >&2
done

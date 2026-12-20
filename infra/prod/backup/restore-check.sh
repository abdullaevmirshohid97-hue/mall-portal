#!/bin/sh
# Restore drill (S17): decrypts a database backup into a throw-away database,
# checks it, and drops it. Needs the age PRIVATE key, brought in only for the drill:
#   docker compose run --rm -v /path/key.txt:/key.txt:ro backup restore-check.sh /key.txt [file]
# Without [file] the newest db-*.dump.age is used. Exit code 0 = the backup is usable.
set -eu
key="${1:?usage: restore-check.sh <age identity file> [backup file]}"
# Names carry a UTC timestamp, so the last one in sort order is the newest.
file="${2:-$(find "${BACKUP_DIR:-/backups}" -maxdepth 1 -name 'db-*.dump.age' | sort | tail -1)}"
[ -n "$file" ] || { echo "restore-check: no db-*.dump.age found" >&2; exit 1; }
check="restore_check_$(date +%s)"
echo "restore-check: $file -> $check"
cleanup() { psql -q -d postgres -c "DROP DATABASE IF EXISTS $check" >/dev/null 2>&1 || true; }
trap cleanup EXIT
psql -q -v ON_ERROR_STOP=1 -d postgres -c "CREATE DATABASE $check"
age -d -i "$key" "$file" | pg_restore --exit-on-error --no-password -d "$check"
psql -v ON_ERROR_STOP=1 -d "$check" -At <<'SQL'
SELECT 'stores: ' || count(*) FROM stores;
SELECT 'users: ' || count(*) FROM users;
SELECT 'audit rows: ' || count(*) FROM audit_log;
SELECT 'audit chain: ' || coalesce('BROKEN at ' || audit_log_verify()::text, 'intact');
SELECT 'migrations: ' || count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL;
SQL
broken=$(psql -At -d "$check" -c "SELECT audit_log_verify()")
[ -z "$broken" ] || { echo "restore-check: audit chain broken at $broken" >&2; exit 1; }
echo "restore-check: ok"

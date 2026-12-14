#!/bin/sh
# Runs once, when the database volume is created.
# db_migrator: owns the schema, runs migrations (ARCHITECTURE 5.0, "Baza rollari").
# db_app:      used by web and worker; not an owner, no BYPASSRLS, so RLS applies.
set -e
psql -v ON_ERROR_STOP=1 -U postgres -d mall \
  -v migrator_pw="$DB_MIGRATOR_PASSWORD" -v app_pw="$DB_APP_PASSWORD" <<'SQL'
CREATE ROLE db_migrator LOGIN PASSWORD :'migrator_pw' CREATEDB NOSUPERUSER NOBYPASSRLS;
CREATE ROLE db_app LOGIN PASSWORD :'app_pw' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

ALTER DATABASE mall OWNER TO db_migrator;
ALTER SCHEMA public OWNER TO db_migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO db_app;

-- Tables and sequences that db_migrator creates later are usable by db_app.
ALTER DEFAULT PRIVILEGES FOR ROLE db_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO db_app;
ALTER DEFAULT PRIVILEGES FOR ROLE db_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO db_app;
ALTER DEFAULT PRIVILEGES FOR ROLE db_migrator IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO db_app;
SQL

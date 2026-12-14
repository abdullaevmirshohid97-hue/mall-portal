# Changelog

Notable changes to this project. Newest first. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions: [SemVer](https://semver.org/).

<!--
Every release (end of a stage) gets one entry. The version in parentheses equals the VERSION file.

## YYYY-MM-DD — Short description (X.Y.Z)
Source: <who asked>, <date> (<their words or the reason>)

### Added
- One item per bullet; the first line stands alone.
### Changed
### Fixed
### Removed

Then: git tag -a vX.Y.Z -m "Short description" && git push --tags
-->

## 2026-12-14 — Stage 1: skeleton, database, staff sign-in (0.1.0)
Source: developer, 2026-12-14 ("PR ni merge qil va Stage 1 ni boshla", "Stage 1 D ni boshla")

### Added
- One Next.js 16 app on three hosts: site, admin.[domain], kabinet.[domain]; a host can never open another area.
- Three languages: /uz (Latin), /cy (Cyrillic, lang="uz-Cyrl"), /ru, picked from the browser language.
- PostgreSQL schema for stores, categories, floors, map versions, zones, promotions, users and store permissions.
- Database roles: db_migrator for migrations, db_app for the app with Row Level Security and no BYPASSRLS.
- Append-only audit log with a hash chain and audit_log_verify().
- Staff sign-in with Better Auth: invite-only, separate __Host- cookies for admin and cabinet.
- Mandatory TOTP 2FA for mall staff with 10 one-time backup codes; optional for store tenants.
- Rate limits: 5 tries per minute on password, TOTP and backup code endpoints.
- Sessions end at once when revoked or when the user's role changes.
- `npm run staff:create` to create staff accounts until invitations exist.
- GET /health with status, version and database state.
- CI on GitHub Actions: lint, unit tests, migrations, DB tests, build, type check, production dependency audit.

### Changed
- Dev and start servers listen on localhost only.


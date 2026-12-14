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

## 2026-12-14 — Stage 2: stores, catalog, mall review, permissions, public pages (0.2.0)
Source: developer, 2026-12-14 ("Stage 2 ni tugat, 0.2.0 relizini chiqar")

### Added
- Design system: day and night tokens with automatic night mode, glass components, design v3 work shell for admin and cabinet.
- Admin: store and category CRUD with roles, card standard with a completeness percent, publish rule and audit log.
- Store cabinet: products with price, sale price, MXIK and stock flag; drag (finger, mouse, pen) and keyboard ordering.
- Product photos up to 4K: private originals, WebP copies 480–3840 px, quality badge, full-screen viewer with swipe and pinch zoom.
- Mall review (F9): new and changed products of a reviewed store wait as "pending"; the admin approves or sends them back with a reason.
- Database triggers that refuse a non-staff publish or a content/photo change on a live product of a reviewed store.
- Superadmin permission matrix per store (F29) with a version check against lost updates; the cabinet menu hides sections the store may not use.
- Store logo upload in the admin: square WebP copies 128/256/512 px, old files removed after the change is committed.
- Public site: stores page with category filter, store page with products and photos, working search on the home page.
- One search key for Uzbek Latin, Uzbek Cyrillic and Russian: «Шарқ», "Sharq" and "ШАРК" find the same store or product.
- Security headers, an upload route with origin, session, rate limit and capped body read, and a bounded image queue.

### Changed
- Roles and sections builder (F48) moved from Stage 2C to Stage 3, together with staff invitations.
- Every database transaction first awaits io(), so Next.js 16 Cache Components never prerenders a database call.
- Cabinet product search filters in memory with the shared search key instead of a SQL "contains" match.

### Fixed
- A reviewer could approve a product the store had changed after the review page was opened; the decision is now refused as "changed".
- Clicking the photo that is already the cover no longer sends a live product back to review.
- Two first-time saves of a store's permissions could both succeed; every store write now locks the store row first.
- A store delete racing a logo upload could leave logo files behind; logos are decoded once instead of three times.
- A trigger refusal after the mall switched review on mid-request now shows a message instead of a server error.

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


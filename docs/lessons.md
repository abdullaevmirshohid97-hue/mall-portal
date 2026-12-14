# Lessons

One line per mistake that was corrected or gotcha that was found, plus the rule
that prevents it next time. Newest first.

<!--
- YYYY-MM-DD — <what happened> → Rule: <what we do from now on>
  e.g. 2026-12-20 — Deploy failed because .env was missing on the server → Rule: every new env var goes into .env.example in the same commit.
-->
- 2026-12-14 — Raising the Next.js server-action body limit to 32 MB for photo upload applied to every action and before auth (found by independent review) → Rule: never raise a global body limit for one endpoint; give big uploads their own route that checks auth first and reads the body with a hard cap.
- 2026-12-14 — A CDP touch tap sent 0 ms after a touch drag ended produced no click (Chrome treats it as stopping a fling) and looked like a page crash → Rule: in touch tests wait ~150–200 ms between gestures, as a real finger does, before calling it a bug.
- 2026-12-14 — A product test inserted a store with raw SQL and failed on "null value in column updated_at": Prisma's `@updatedAt` is filled by the client, the column has no DB default → Rule: test rows written with raw SQL set `updated_at = now()` (or go through Prisma).
- 2026-12-14 — `Set-Content -Encoding utf8` in Windows PowerShell 5.1 wrote a BOM at the top of a test file → Rule: edit source files with the editor tools or Python, never with Set-Content; if PowerShell must write, check the first bytes.
- 2026-12-14 — After saving, the product form lost its "Saqlandi" message because its React key included `updatedAt`, so the refresh re-mounted it → Rule: key a form by the record id only; let the form's own submit counter re-mount it.
- 2026-12-14 — After a schema change the running dev server kept the old Prisma client, so creating a store failed with "Unknown argument `unit`" although all DB tests passed; then TaskStop killed only the shell and the orphaned Next.js process kept port 3000 → Rule: after `prisma generate` restart the dev server, and check the port is free (stop the leftover node process by its PID) before starting it again.
- 2026-12-14 — Claude Code was opened in d:\dev, so the repo hooks (prompt log, secret check) silently never ran all day; the edit check also ignored files written through Bash and allowed edits when it crashed → Rule: open the agent in the repo root, make security hooks fail closed, and back them with a git pre-commit check that no tool can skip.
- 2026-12-14 — The concept font Plus Jakarta Sans has only cyrillic-ext, so /ru and /cy would silently render in a fallback font → Rule: before picking a font, check its subsets in next/font font-data.json for every language we ship (latin, latin-ext, cyrillic).
- 2026-12-14 — Vitest failed every file with "Cannot read properties of undefined (reading 'config')" when started from Git Bash at /d/dev (lowercase d:), but passed from PowerShell at D:\ → Rule: on Windows run Node test tools from PowerShell or a path with the uppercase drive letter; the same file under two drive spellings loads twice.
- 2026-12-14 — I reported "Stage 1 100% done" while the pages were plain placeholders; the developer judged the product by its look → Rule: when a stage is done, say plainly which parts are placeholders (design, demo data) and when the real version comes.
- 2026-12-14 — Our auth tests passed, but an independent review still found 7 issues (spoofable IP header, reachable 2fa/disable, shared secret across areas) → Rule: auth libraries expose many endpoints by default; allowlist the ones we use and have every auth change reviewed by a fresh session before push.
- 2026-12-14 — next dev ran in the background on 0.0.0.0:3000, so the dev app was open to the local network → Rule: dev and start scripts bind to localhost; check `netstat -ano | grep LISTEN` after starting any server.
- 2026-12-14 — Better Auth silently disables its origin/CSRF check when NODE_ENV=test, so a CSRF test "passed" for the wrong reason at first → Rule: set security switches explicitly in config (disableOriginCheck: false), never rely on environment defaults.
- 2026-12-14 — A Playwright wait for `[role=alert]` matched Next's hidden route announcer, so an error screenshot showed the wrong state → Rule: in UI tests select our own element (`p[role=alert]`), not a bare role.

- 2026-12-14 — Next.js 16 scaffold warns "This is NOT the Next.js you know": middleware is now proxy.ts and docs ship in node_modules/next/dist/docs → Rule: before writing framework code, read the bundled docs of the installed version, not memory.
- 2026-12-14 — AI added a per-store marketing consent gate the developer never asked for; the developer removed it → Rule: when a requirement adds a restriction on users or business (consent, limits, approvals), propose it as a question, do not write it into the PRD as a rule.
- 2026-12-14 — DB role named `mall_owner` was read as "the mall owner" (a business user on a subdomain) → Rule: name technical roles by what they do (`db_migrator`, `db_app`) and never reuse business words (owner, admin, mall) for database or system accounts.
- 2026-12-13 — Brainstorm decided marketplace + payment in v1 from voice messages; the customer's written TZ then put both in stage 3 → Rule: before locking scope, ask whether the customer has any written spec, and treat a written spec as stronger than our reading of voice notes.

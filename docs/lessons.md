# Lessons

One line per mistake that was corrected or gotcha that was found, plus the rule
that prevents it next time. Newest first.

<!--
- YYYY-MM-DD — <what happened> → Rule: <what we do from now on>
  e.g. 2026-12-20 — Deploy failed because .env was missing on the server → Rule: every new env var goes into .env.example in the same commit.
-->

- 2026-12-14 — Next.js 16 scaffold warns "This is NOT the Next.js you know": middleware is now proxy.ts and docs ship in node_modules/next/dist/docs → Rule: before writing framework code, read the bundled docs of the installed version, not memory.
- 2026-12-14 — AI added a per-store marketing consent gate the developer never asked for; the developer removed it → Rule: when a requirement adds a restriction on users or business (consent, limits, approvals), propose it as a question, do not write it into the PRD as a rule.
- 2026-12-14 — DB role named `mall_owner` was read as "the mall owner" (a business user on a subdomain) → Rule: name technical roles by what they do (`db_migrator`, `db_app`) and never reuse business words (owner, admin, mall) for database or system accounts.
- 2026-12-13 — Brainstorm decided marketplace + payment in v1 from voice messages; the customer's written TZ then put both in stage 3 → Rule: before locking scope, ask whether the customer has any written spec, and treat a written spec as stronger than our reading of voice notes.

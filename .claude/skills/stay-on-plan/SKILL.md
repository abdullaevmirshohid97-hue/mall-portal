---
name: stay-on-plan
description: Keeps work on the mall-portal project on the line its own docs set. Use before starting and after finishing any change in this repo (a feature, a fix, a stage, a review, a release), whenever the developer asks "where are we", "qancha qoldi", "keyingi bosqich", "rejadan chiqmasin", "holat", or asks for a progress report in percent, and before calling anything done. It checks the change against AGENTS.md, docs/STAGES.md, docs/PRD.md, docs/ARCHITECTURE.md (5.2 security checklist), TODOS.md and CHANGELOG.md, and measures progress from the code, not from checkboxes.
---

# Stay on plan (mall-portal)

The plan of this project lives in the repo. Every change is checked against it
before and after. AGENTS.md stays the single source of rules; this skill only
says how to hold a change against the plan. If this file and AGENTS.md differ,
AGENTS.md wins, and you fix this file.

## The line, in order of authority

1. The developer's explicit instruction in this conversation (record an override in `docs/decisions.md`).
2. `AGENTS.md`: six phases in order, documentation rules (section 6), engineering rules (section 7), mentor commands (section 8).
3. `docs/STAGES.md`: releases R1 (stages 1–7), R2 (8–14), R3 (15–16, proposals); each stage has a goal, steps, "Tayyor deb hisoblanadi" (definition of done) and a version.
4. `docs/PRD.md`: requirements F1–F51 with Must / Should / Could; stakeholder questions live in `docs/OPEN_QUESTIONS.md` (#numbers), never invented.
5. `docs/ARCHITECTURE.md`: design, and section 5.2, the S1–S30 security checklist with the stage that owns each item.
6. `docs/decisions.md` (newest first; a later entry supersedes an earlier one), `TODOS.md`, `CHANGELOG.md`, `VERSION`.

## Before a change

1. Read `TODOS.md` (`## Now`, `## Open`), the top of `CHANGELOG.md` and `docs/decisions.md`, and `git log --oneline -15`. Check open PRs and branches (`gh api repos/{owner}/{repo}/pulls?state=open`) so the change does not collide with work in flight.
2. Name the stage and the F-numbers the change serves. If it serves none, it is scope creep: say so, and either put it in `docs/OPEN_QUESTIONS.md` for the stakeholder or ask the developer, and record the answer in `docs/decisions.md`.
3. If the change touches money, auth, customer data, a public endpoint or a database policy, list the S-items of ARCHITECTURE 5.2 it must keep, and the R2 rules in STAGES.md ("pul faqat serverda", append-only ledgers, database-level guarantees, webhook checks, RLS per store).
4. Where the docs do not cover a decision, mark it **ASSUMPTION** (PRD or OPEN_QUESTIONS) and log it in `docs/decisions.md`. Never decide silently.

## While working

- One small step = one Conventional Commit. Tests for important logic; a DB test for every database guarantee you rely on.
- The database holds the rule, not only the app: a new table gets RLS scoped by store or customer; a SECURITY DEFINER function gets `SET search_path = public, pg_temp`, a caller check, and `REVOKE ... FROM PUBLIC, db_app` unless db_app must call it (`FROM PUBLIC` alone is not enough here: `01-roles.sh` grants EXECUTE by default).
- Money switches and customer-data switches change only with a fresh 2FA code (step-up), like payment keys.
- New migrations get a timestamp after the newest one in `web/prisma/migrations`; check open branches for timestamps they already use.

## After a change (definition of done)

Run and read the output; never claim a result you did not see:

```sh
python3 -m unittest discover -s scripts/tests   # hooks
python3 scripts/docs_check.py                   # docs format
cd web && npm run lint && npm test && npm run db:deploy && npm run test:db && npm run build && npx tsc --noEmit
cd ../bot && npm run typecheck && npm test && npm run build
```

Then hold the docs against the code, in the same commit or the next one:

- The stage's "Tayyor" lines: tick only what a test or a measurement shows; name the test file.
- ARCHITECTURE 5.2: the S-items of this stage are true in code; a partial one says "qisman" and why.
- README "Tayyor" / "Qisman" rows match the code; no feature is described that does not exist.
- TODOS: `## Now` updated; every Must gap still open is an `- [ ]` line; finished items move to `## Done` with the version.
- At the end of a stage: VERSION bump, CHANGELOG entry (format in AGENTS.md section 6), tag suggestion.
- The prompt journal `ai-log/sessions/YYYY-MM-DD.md` has an entry for the developer's request (AGENTS.md section 3).

## Measuring progress (for "qancha bajarildi")

Measure from the code, then from the docs:

1. For each stage in STAGES.md, check each step exists in code (route, server module, migration, test). Score the stage 0–100% by its steps; a step that works only with a fake provider or waits on a stakeholder answer counts as done in code, and is named as waiting.
2. Weight stages by their planned days in STAGES.md. Phase 5 (Ship) counts the live URL and a real deploy; Phase 6 (Reflect) counts `PORTFOLIO.md` and `ai-log/PROGRESS.md` written by the developer.
3. For PRD Must items, list each one that is missing or partial, with the file that shows it.
4. Report: overall %, then per release and stage, then the Must gaps, then what waits on the stakeholder (#numbers).

## Drift signs to fix on sight

- A doc line copied from another stage, a stale version or date, a checkbox without a test.
- Docs naming a library or service the code does not use (check `package.json` and `docs/decisions.md`).
- A Must item placed in a stage that does not contain it.
- A security item marked done in 5.2 or README that the code does not do.
- A TODOS item about a question that `docs/decisions.md` already answered.

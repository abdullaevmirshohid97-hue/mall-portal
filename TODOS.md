## Now
Phase 3 (compressed): three entry points (site, admin., kabinet.) with customer-only signup and per-store customer base added to PRD (F32, F33), ARCHITECTURE and STAGES; PR #1 (docs only) open.
Next: developer reviews and merges PR #1; customer's lawyers answer #36 and #38; then Stage 1.

## Open
- [ ] Review and merge PR #1 (PRD v0.4, decisions, STAGES)
- [ ] Ask the customer OPEN_QUESTIONS #31 (what "automatic cash register" means) and #32 (which payment providers each store has)
- [ ] Ask the customer's lawyers #36 (server location for personal data) and #38 (which customer data a store may see and export)
- [ ] Decide customer signup method (#37: phone SMS code or Telegram)
- [ ] Decide remaining stack proposals: Tailwind UI, aiogram, media on volume, monitoring (OPEN_QUESTIONS #34)
- [ ] RESEARCH part 2: map editor approach, bot library, similar products
- [ ] Stage 1 A: Next.js skeleton, i18n (Latin, Cyrillic, Russian), design tokens
- [ ] Stage 1 B: PostgreSQL schema and migrations
- [ ] Stage 1 C: auth, roles, admin 2FA, rate limiting
- [ ] Stage 1 D: /health, CI, .env.example

## Phases
- [ ] 1. Brainstorm: docs/brainstorm/, docs/OPEN_QUESTIONS.md, docs/PRD.md v1
- [ ] 2. Research: docs/RESEARCH.md (similar products, tools, stack, with sources)
- [ ] 3. Planning: detailed PRD, docs/ARCHITECTURE.md, docs/STAGES.md, docs/decisions.md, project README
- [ ] 4. Build: stage by stage, VERSION + CHANGELOG + git tag per stage
- [ ] 5. Ship: live URL, docs/DEPLOY.md with rollback steps
- [ ] 6. Reflect: PORTFOLIO.md, ai-log/PROGRESS.md

## Done
- [x] Fork the template (0.0.0)
- [x] Choose a project: projects/mall-portal (0.0.0)
- [x] Brainstorm rounds 1–2 and PRD v0.1 draft (0.0.0)
- [x] Customer TZ v1.0 analyzed, PRD v0.2 draft (0.0.0)
- [x] Scope decided: TZ MVP + route as Should (0.0.0)

## Now
Phase 4 (Build), Stage 1 on branch stage-1 (PR #2): A (skeleton, 3 hosts, 3 languages) and B (Prisma schema, db_migrator/db_app, RLS, append-only audit log; 11 unit + 12 DB tests) done.
Stage 1 C (Better Auth: invite-only staff, admin 2FA + backup codes, revocation, __Host- cookies, rate limits; independent review fixed; 28 DB + 19 unit tests) done. Next: Stage 1 D — /health, CI, then 0.1.0.

## Open
- [ ] Ask the customer OPEN_QUESTIONS #31 (what "automatic cash register" means) and #32 (which payment providers each store has)
- [ ] Ask the customer's lawyers #36 (server location for personal data) and #38 (which customer data a store may see and export)
- [ ] Decide customer signup method (#37: phone SMS code or Telegram)
- [ ] Decide remaining stack proposals: Tailwind UI, aiogram, media on volume, monitoring (OPEN_QUESTIONS #34)
- [ ] RESEARCH part 2: map editor approach, bot library, similar products
- [ ] Stage 1 D: /health, CI, .env.example
- [ ] Configure the reverse proxy to set X-Real-IP to the real client IP (rate limit and session IP depend on it)
- [ ] Stage 3 invitations: replace the staff:create bootstrap password with an invite link and a forced password set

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

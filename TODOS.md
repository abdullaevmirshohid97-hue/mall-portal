## Now
Phase 4 (Build): Stage 2 (0.2.0) on branch stage-2. 2.0 and 2A done; 2B in progress in design v3: products, big photos (480–3840 WebP), drag sorting and the cabinet are built and tested.
Next in 2B: moderation queue (F9), store logo upload, independent review of the upload and product actions. Waiting: OPEN_QUESTIONS #45, #46, #56, #57, #58.

## Open
- [ ] Independent review (fresh session) of Stage 2B write actions: product service, photo upload, /media route
- [ ] Stage 2B: moderation queue for store changes (F9) and store logo upload
- [ ] Before the repo goes public: add gitleaks (or similar) in CI as a second secret scanner
- [ ] Retake the Stage 1 C auth screenshots in the new design (README 2FA image still shows the old colours)
- [ ] Ask the customer #41 (screens and kiosks: count, size, devices), #43 (who places ads, marketing role), #44 (video requirements)
- [ ] Ask the customer OPEN_QUESTIONS #31 (what "automatic cash register" means) and #32 (which payment providers each store has)
- [ ] Ask the customer's lawyers #36 (server location for personal data) and #38 (which customer data a store may see and export)
- [ ] Decide customer signup method (#37: phone SMS code or Telegram)
- [ ] Decide remaining stack proposals: Tailwind UI, aiogram, media on volume, monitoring (OPEN_QUESTIONS #34)
- [ ] RESEARCH part 2: map editor approach, bot library, similar products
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
- [x] Stage 2A: admin store and category CRUD with role checks, audit log and publish rule (stage-2)
- [x] Hooks recovered and verified in real Claude Code sessions in the repo root: prompt log with session id and redaction, Bash secrets blocked, clean commands pass, pre-commit check (stage-2)
- [x] Stage 1 A: Next.js skeleton, three hosts, three languages (0.1.0)
- [x] Stage 1 B: Prisma schema, DB roles, RLS, append-only audit log (0.1.0)
- [x] Stage 1 C: Better Auth staff sign-in, admin 2FA, revocation, rate limits, independent review (0.1.0)
- [x] Stage 1 D: /health, CI, .env.example, project README (0.1.0)
- [x] Fork the template (0.0.0)
- [x] Choose a project: projects/mall-portal (0.0.0)
- [x] Brainstorm rounds 1–2 and PRD v0.1 draft (0.0.0)
- [x] Customer TZ v1.0 analyzed, PRD v0.2 draft (0.0.0)
- [x] Scope decided: TZ MVP + route as Should (0.0.0)

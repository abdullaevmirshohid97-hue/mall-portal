## Now
Phase 4 (Build): Stage 1 released — PR #2 merged into main, tag v0.1.0 (2026-12-14). Design and kiosk work continues on branch stage-2. New scope: premium design, screens/kiosks with ads, kiosk → phone route (PRD v0.5 F34–F37).
Next: developer decides #39 (web/PWA vs React Native), #40 (design concept), #42 (kiosk in R1); then Stage 2 starts with the design system.

## Open
- [ ] Developer: decide #39 platform, #40 design direction, #42 screens/kiosk in R1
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
- [x] Stage 1 A: Next.js skeleton, three hosts, three languages (0.1.0)
- [x] Stage 1 B: Prisma schema, DB roles, RLS, append-only audit log (0.1.0)
- [x] Stage 1 C: Better Auth staff sign-in, admin 2FA, revocation, rate limits, independent review (0.1.0)
- [x] Stage 1 D: /health, CI, .env.example, project README (0.1.0)
- [x] Fork the template (0.0.0)
- [x] Choose a project: projects/mall-portal (0.0.0)
- [x] Brainstorm rounds 1–2 and PRD v0.1 draft (0.0.0)
- [x] Customer TZ v1.0 analyzed, PRD v0.2 draft (0.0.0)
- [x] Scope decided: TZ MVP + route as Should (0.0.0)

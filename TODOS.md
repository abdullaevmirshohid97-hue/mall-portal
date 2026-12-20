## Now
Phase 4 (Build). R1 (0.7.0) is merged into main (PRs #5, #6, #7): complete as code, tested locally, not deployed.
R2 plan accepted (2026-12-21, docs/STAGES.md): Stage 8 payments → 9 stock → 10 orders → 11 receipts → 12 returns → 13 POS → 14 reports (1.0.0).
Next: Stage 8 A (payment key vault) on branch stage-8; the real server still waits for #88.

## Open
- [ ] Ask the customer #89 (which provider takes Visa/Mastercard online: ATMOS, Octo, Click) and get sandbox merchant accounts for Payme, Click and ATMOS
- [ ] Ask the customer #88 (server location / personal data in Uzbekistan), then deploy R1 by docs/DEPLOY.md and run scripts/smoke.sh with PROXY=1
- [ ] On the real server: check X-Real-IP shows real client addresses; add an AAAA record only with Docker IPv6 enabled
- [ ] Ask the customer #87 (analytics: which numbers the mall wants to see and share with tenants)
- [ ] Monthly on the server: site_stats_prune(400) and the restore drill (docs/DEPLOY.md)
- [ ] Ask the customer #85 (mall hours: when screens go dark and come back)
- [ ] Run the infra/kiosk/README.md checklist on the first real kiosk (Ubuntu 24.04): lock keys, crash/watchdog restart, offline, block from admin, Chromium policy, and re-measure the swap (≤ 20 ms)
- [ ] Ask the customer #44/#63 again: app limits are wider (100 MB, 3–120 s) than the assumptions (50 MB, 5–60 s); confirm or narrow
- [ ] When the mall creates the bot (#80): set TELEGRAM_BOT_USERNAME (web) and BOT_TOKEN/BOT_WEBHOOK_SECRET (bot), run setWebhook (DEPLOY.md), try /start, a store card and the cabinet link on a real phone
- [ ] Ask the customer #86 (may tenants edit through the bot, or only read?) and the mall address/hours/phone for the bot (MALL_ADDRESS, MALL_HOURS, MALL_PHONE)
- [ ] Fix scripts/secrets_patterns.py public-prefix pattern: add a word boundary so names with the prefix inside a word are not flagged; add a hook test
- [ ] Ask the customer #83 (do store promotions go through mall review?) and #84 (promo code uniqueness, public or not, per-customer limit)
- [ ] Tune route timings after the pilot (#81: lift wait, escalator/stairs per floor, one-way escalators)
- [ ] Map editor: refactor its pan/zoom onto the shared useViewport hook
- [ ] Measure touch timings on a production build (dev numbers: tap→photo 22 ms, swipe 17 ms)
- [ ] Write docs/DEPLOY.md load-protection part: nginx limit_req, static /media, CDN
- [ ] Developer: clarify "only desktop" (#60)
- [ ] Ask the customer #62 (offline sales), #63 (playlist rules), and the kiosk screen size and touch panel model (#61 follow-up)
- [ ] Before the repo goes public: add gitleaks (or similar) in CI as a second secret scanner
- [ ] Retake the Stage 1 C auth screenshots in the new design (README 2FA image still shows the old colours)
- [ ] Ask the customer #41 (screens and kiosks: count, size, devices), #43 (who places ads, marketing role), #44 (video requirements)
- [ ] Ask the customer OPEN_QUESTIONS #31 (what "automatic cash register" means) and #32 (which payment providers each store has)
- [ ] Ask the customer's lawyers #36 (server location for personal data) and #38 (which customer data a store may see and export)
- [ ] Decide customer signup method (#37: phone SMS code or Telegram)
- [ ] Decide remaining stack proposals: Tailwind UI, aiogram, media on volume, monitoring (OPEN_QUESTIONS #34)
- [ ] RESEARCH part 2: map editor approach, bot library, similar products
- [ ] Public store page: pagination or "load more" (now capped at 240 products per page)
- [ ] Ask the customer #65 (what mall review covers; price edits live; keep the old version visible while pending?)
- [ ] Retake the cabinet product screenshots with the review states for the README
- [ ] Build warning: media.ts mediaRoot() path.resolve(process.env.MEDIA_ROOT) makes Turbopack trace the whole project; find the documented fix before deploy (Phase 5)

## Phases
- [ ] 4. Build: stage by stage, VERSION + CHANGELOG + git tag per stage
- [ ] 5. Ship: live URL, docs/DEPLOY.md with rollback steps
- [ ] 6. Reflect: PORTFOLIO.md, ai-log/PROGRESS.md

## Done
- [x] R1 merged into main: PR #5 (stage-5), #6 (stage-6), #7 (stage-7), CI green on each (0.7.0)
- [x] Release 0.7.0: analytics (sources, stores, searches), audit log page with chain check, robots/sitemap/JSON-LD and mall channels, production stack (Docker, Caddy, encrypted backups, restore drill), smoke test (0.7.0)
- [x] Independent review of Stage 7: 0 critical, 2 high + 3 medium + 4 low fixed (secrets per container, safe backup pruning, term cap table, IPv6 /64, HSTS, audit redaction, verify limit) (0.7.0)
- [x] Independent review of Stage 6: 0 critical/high, 1 medium + 5 low fixed (proxy rule committed, private-chat tenant commands, linked id shown, claim upsert, body cap, global limit) (0.6.0)
- [x] Release 0.6.0: Telegram bot — visitors (search, store card, promotions, address, site, /start store-/qr-), tenants (cabinet link, /mystore, /unlink), internal API with service token (0.6.0)
- [x] Release 0.5.0: screens, ads, playlist templates, kiosk flow, statistics, night hours, kiosk shell (0.5.0)
- [x] Independent review of Stage 5: 0 critical/high, 2 medium + 5 low fixed (statistics bounds, limit order, limiter eviction, client IP, switch-off revokes tokens, function grants, upload concurrency) (0.5.0)
- [x] Stage 5 B3: kiosk shell infra/kiosk — Ubuntu 24.04 + cage + Chromium kiosk via systemd, watchdog, locked policy, hardened OS; pairing keypad and DeviceGuard (0.5.0)
- [x] Stage 5 D: screen statistics (ads shown, kiosk opens, routes, kiosk QR scans) as hourly counters written only through SQL functions, admin "Statistika" tab; screens black in SCREEN_SLEEP_HOURS; theme on the Tashkent clock; night map panel readable again (stage-5)
- [x] Stage 5 C: kiosk flow — ads with "Qayerga borasiz?", on-screen keyboard (Latin/Cyrillic) and categories, route on the public map in kiosk mode with "you are here", phone QR to the public site (bot QR when set), back to ads after 60 s; works with the server down (stage-5)
- [x] Stage 5 B2: playlist templates — per-slot seconds, time window and week days (checked on the device, Tashkent clock), background colour and background ad, "Nusxa olish"; swaps measured (median 0.4 ms, max 7.4 ms) (stage-5)
- [x] Stage 5 B: screen ads (picture/video upload, store caption, dates), playlists as screen groups, device player with Service Worker — keeps playing and reloads with the server down (stage-5)
- [x] Stage 5 A: ekran. device area — screens registered in admin, one-time 8-digit pairing code (15 min), hashed revocable device token in a __Host- cookie, heartbeat, "screens" role section (stage-5)
- [x] Release 0.4.0: roles builder, invitations, promotions, promo codes, QR points (0.4.0)
- [x] Independent review of Stage 4 (roles, invitations, promotions, promo codes, QR, proxy): 2 medium + 7 low found, 8 fixed, 1 kept by design (stage-4)
- [x] Stage 4 C–D: QR points — /q/<code> sticker link (site map with "You are here", bot, or choice page), admin list and per-point page with counters, 30-day chart, printable SVG sticker; scans counted once per visitor per 10 min (stage-4)
- [x] Stage 4 B: promo codes — store and mall codes (percent/amount, dates, limit, link to a promotion), till check and use in the cabinet, admin list with totals and switch-off, active linked code on the promotion page; limit held by the database (stage-4)
- [x] Stage 4 A: promotions — store promotions on own products, mall campaigns, review, banner, site list/detail/store strip, ended ones hidden by RLS (stage-4)
- [x] Fix: action redirects on admin./kabinet. rendered the public site page (proxy now reads X-Forwarded-Host) (stage-4)
- [x] Stage 4 E3: one-time invite links (72 h, hashed token, copy button, revoke); the invited person sets a password with a button, then signs in and turns on 2FA (stage-4)
- [x] Stage 4 E2: admin "Xodimlar va rollar" — role builder (3 languages, section levels), move staff between roles, switch access off/on; menu and home cards follow the role (stage-4)
- [x] Stage 4 E1: roles table, users.role = superadmin/staff/tenant, built-in content_manager and analyst roles, permission checks read from the role on every request (stage-4)
- [x] Stage 3 released: map editor, map versions, public map, multi-floor routes, phone QR, Telegram button, interior photos (0.3.0)
- [x] Phase 3. Planning: detailed PRD, ARCHITECTURE, STAGES, decisions, project README (0.0.0)
- [x] Phase 2. Research: docs/RESEARCH.md (0.0.0)
- [x] Phase 1. Brainstorm: docs/brainstorm/, OPEN_QUESTIONS, PRD v1 (0.0.0)
- [x] F51 map: interior photo strip in the store panel, tap = full screen with swipe and zoom (0.3.0)
- [x] F51 admin: interior photos in the moderation queue (approve / send back with a reason), count on the admin home card (0.3.0)
- [x] F51 cabinet: "Do'kon rasmlari" section — upload with progress, review state and reason, make first, delete (0.3.0)
- [x] F51 database: store_photos with per-photo review, RLS, guard trigger, max 6 (0.3.0)
- [x] "Telegramda ochish" button on the store page and the map panel (t.me/<bot>?start=store-<slug>), hidden while TELEGRAM_BOT_USERNAME is empty (0.3.0)
- [x] "Telefonga olish" QR in the map route panel (kiosk, tablet, desktop); /map?store=…&from=…[&lift=1] opens the route by itself on the phone (0.3.0)
- [x] /health reads the version from the root VERSION file (was web/package.json, showed 0.1.0 after 0.2.0) (0.3.0)
- [x] docs_check hook: reacts only to real git commit/push (no false alarms on grep/echo, heredoc-safe), covers PowerShell (0.3.0)
- [x] Local dev server on :3000 restarted; site, admin, cabinet and map pages return 200 (0.3.0)
- [x] Stage 3 independent review: no critical/high; 1 medium (store page loaded the whole map) and 4 low findings fixed, 1 nit noted (0.3.0)
- [x] Stage 2 released: search (Latin/Cyrillic/Russian), public stores pages, mall review queue, permission matrix, store logo (0.2.0)
- [x] Stage 2 independent review: 1 medium and 6 low findings fixed or capped (0.2.0)
- [x] Stage 2B independent security review: 7 findings fixed (upload route, headers, store trigger, row locks, image limits, media streaming) (stage-2)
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

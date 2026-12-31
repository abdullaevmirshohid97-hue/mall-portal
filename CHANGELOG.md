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

## 2026-12-27 — Design v8 "Lola": one look for the site, kiosk and work screens (1.5.0)
Source: developer, 2026-12-21 and 2026-12-27 ("Loyiha dizaynini ham ide qilip menga boshqacha styled korsatchi agar menga yoqsa almashtiraman"; picked "Lola" out of four concepts)

### Changed
- One token set for the site, kiosk, cabinet and admin: lavender background, white cards with a soft violet shadow, violet for the main action, orange for sales and badges.
- Nunito replaces Manrope (site) and Inter (work screens): rounded, full Cyrillic, digits line up in tables.
- Cards are solid white instead of frosted glass; the moving colour blobs behind the site are gone.
- Site header: gradient "P" logo, violet active section; search bars with a violet border.
- Cabinet and admin: white sidebar with a violet active item instead of the dark one.
- Active filters and main buttons that were black are violet; "Order" buttons are violet; sale and cart badges are orange.
- Kiosk: violet search field, keys and selected category.
- The floor map (site, kiosk, editor) keeps its paper-and-gold look for now; it moves to Lola in the next step.

## 2026-12-27 — The deploy script cleans up after itself (1.4.4)
Source: developer, 2026-12-27 ("tozalashni qo'shib 1.4.3 ni tayyorla"). 1.4.3 is only a tag, put on the code of 1.4.2 before VERSION was raised; it was never released, so this is 1.4.4.

### Added
- After a good deploy the 3 newest versions stay and older ones are deleted, never the running one or the one to go back to; the build cache is kept under 2 GB. Also by hand: `bash deploy.sh clean`.

### Fixed
- A tag whose VERSION file says another version is refused at once, not after a 10-minute build.

## 2026-12-27 — First live test server and one command for every deploy (1.4.2)
Source: developer, 2026-12-27 ("serverga kodni joylash uchun aniq xaritalik script ber")

### Added
- The test portal is live with sample data: https://mall.karopka.uz (admin., kabinet., ekran. in front of it).
- `infra/prod/deploy.sh`: puts a version on the server in seven steps, with a backup before the database changes; an unhealthy version is replaced by the old one by itself. Also `rollback` and `status`.
- Limits for a small shared server (`docker-compose.small.yml`) and a safe step that adds our hosts to the server's own Caddy (`add-to-host-caddy.sh`).

### Fixed
- The smoke test sometimes said that the order page does not ask to sign in, although it does.

## 2026-12-24 — Independent review of 1.1.0-1.4.0: every finding above "nit" handled (1.4.1)
Source: developer, 2026-12-24 (independent security review); 0 critical, 1 high, 3 medium, 9 low

### Fixed
- "Xaridlarim", the order pages and the bot's list no longer fail when a store the customer bought from is hidden.
- When the SMS provider does not work, approved promo messages wait instead of being lost, and use nothing of the store's monthly number.
- On a shared server the visitor's address is believed only from the outer proxy itself; another container can no longer forge it.
- When the server's own proxy runs in Docker, visitors keep their own address (a common network with a fixed address); a wrong connection closes the site with a clear message instead of making all visitors share one limit.
- One phone number gets at most 10 sign-in codes a day; the superadmin sees a warning while the site-wide limit is off.
- Unsubscribing works for everybody, also behind one mobile operator address; subscription, hour and the store's rights are checked before each message.
- The till limit for customer codes counts only wrong codes, so a busy store is not stopped, and a burst of parallel tries cannot pass it.
- A code whose SMS was slow still works; two customers can no longer clash on an old till code.
- No order can be made for an account erased in another tab; erasure also clears the store's notes and replies about the person.

### Changed
- The monthly promo SMS number counts paid SMS parts, not people.
- Old sign-in codes and expired sessions are deleted by the 5-minute timer.
- The customer sees which Telegram account is connected.

## 2026-12-24 — Promo messages to subscribed customers (1.4.0)
Source: developer, 2026-12-23 (F33)

### Added
- Customers subscribe to promo messages on "Xaridlarim" and leave with one press there or through the link in every message.
- A store writes a short message to its own subscribed customers; the mall approves it before it goes out. The superadmin can write to all subscribers with a 2FA code.
- Messages go by the bot to people who connected it, otherwise by SMS, only between 9:00 and 21:00.
- The superadmin sets how many promo SMS each store may send in a month (0 = none, the default).

## 2026-12-24 — Order steps per store and serial numbers per unit (1.3.0)
Source: developer, 2026-12-23 (F23, F40)

### Added
- The superadmin chooses extra order steps for each store ("Ko'rib chiqildi", "Yig'ilmoqda", "Yo'lda"); the store moves the order on and the customer sees it. A handed-over delivery shows as "Yetkazildi".
- Serial numbers: typed in with a delivery, scanned at the till, sold only once, picked on a partial return; the stock page shows one unit's way from the delivery to the receipt and seller.
- The customer sees the serial numbers of their purchases.

## 2026-12-24 — Category KPI, pay report files, the way to a promotion, content reminder (1.2.0)
Source: developer, 2026-12-23 (F20, F36, F42 with Excel and PDF)

### Added
- A seller can have another KPI percent for some product categories; a return takes back the percent the line was sold with.
- The monthly pay report downloads as Excel and prints or saves as PDF; each Excel download is written to the audit log.
- Promotions show the store's floor and "Yo'lni ko'rsatish" on the site; the bot shows the floor and a route button per store.
- The cabinet reminds the store when its content has not changed for 30 days, with a "Hammasi to'g'ri" button; the mall sees how many days in the store list.

## 2026-12-24 — Customers own their purchases and data (1.1.0)
Source: developer, 2026-12-23 (F43, admin roles with 2FA, SMS limits set by the superadmin, customers can delete their data)

### Added
- "Xaridlarim" on the site: every purchase, online and at a till, with pictures, the receipt number, refunds and the last day to return it.
- One-time customer code for the till (8 digits or QR, 5 minutes, one use): the sale is saved in the customer's history only with their own consent.
- Bot: `/xaridlar` and a menu button show the last purchases after the customer connects the bot from the site.
- Customers can erase their personal data; the stores' sales records stay without a name. Refused while an order or a return is open.
- Superadmin page for the SMS sign-in limits, with the number of codes sent.

### Changed
- Creating, changing or deleting an admin role, moving or switching off a staff member and inviting one need the superadmin's fresh 2FA code.
- The site-wide limit of 300 codes an hour is off by default and the limit per address is 30 an hour (was 10); both are settings now.

## 2026-12-23 — Ready for the test server: Eskiz SMS, shared VPS, demo data (1.0.4)
Source: developer, 2026-12-23 (Hostinger VPS with other projects, korobka.uz subdomains, SMS by eskiz.uz)

### Added
- SMS through Eskiz.uz (`SMS_PROVIDER=eskiz`): signs in by itself, renews the token, never logs numbers or codes.
- The production stack can run on a VPS where another proxy already has ports 80 and 443 (`docker-compose.shared.yml`, `Caddyfile.shared`, an example for the outer proxy).
- `npm run demo:seed` and the `demo` job: sample products with drawn pictures, stock, promotions, sellers and a month of till sales.
- `ROBOTS_TAG` keeps a test server out of search engines.
- The smoke test also checks the cart, customer sign-in, the order list and the Click webhook.
- DEPLOY.md: a first-day settings table, the shared VPS guide and load protection.

### Fixed
- When the migration job was the first to use the media volume, the site could not save photos (the volume belonged to root).
- Connections that open and send nothing are closed after 10 seconds.

## 2026-12-23 — Seven older review findings fixed, analytics table bounded (1.0.3)
Source: developer, 2026-12-23 (merge PR #8, re-run the tests first, check the P1)

### Fixed
- Analytics (P1): the public counter could be made to add up to 1.44 million rows a day; a day now opens at most 20,000 new rows and the overflow is counted in one coarse row per hour and kind.
- Promotion review: a decision sent without the "seen" version is treated as changed, not accepted.
- A promo code is refused at checkout when the mall has switched promo codes off for the store.
- The paired screen's device cookie is renewed while the screen works.
- The kiosk installer accepts plain http only for localhost.
- Screen statistics are capped per screen and hour, not per advertisement row.
- Telegram webhook bodies are capped while they are read; the 413 answer now reaches the client instead of a reset connection.
- The build no longer traces the whole project because of the media folder path.

## 2026-12-21 — Four-angle review of 1.0.x: fixes, database guards and the plan made true (1.0.2)
Source: developer, 2026-12-21 ("loyiha ni shuyergacha qilingan ishlarini kamchiligini 4 ta agent bilan tekshir va qanday during kamchiligi bolsa tuzatio ket … loyihani chizig'idan chiqmasin skill yoz")

### Added
- Project skill `.claude/skills/stay-on-plan`: how any session checks a change against AGENTS.md, STAGES, PRD, ARCHITECTURE 5.2 and TODOS before and after, and how progress is measured from the code.
- A store can return the money of a Click-paid order it cannot fulfil ("Pulni qaytarib bekor qilish"): Click reversal, then the order is cancelled and its stock freed.
- STAGES: Stage 16 proposal (customer card F45 and purchase history F43, waiting on #55 and #94).
- Smoke test: the Payme webhook refuses an unknown store, and the cabinet sales export needs a session.

### Changed
- Turning online payment, payment management, the sales section or the customer export on or off for a store needs the superadmin's fresh 2FA code.
- A payment webhook spends the store's rate budget only after its key or signature matched, so unsigned floods cannot block real payments.
- Each next 5 wrong till PINs lock the person twice as long (15 min, 30 min, … up to a day); the count resets only with the right PIN or a new PIN.
- A payment key revoked or past its grace is no longer used for Click refunds: the store's active key signs them.
- Lint fails on any warning; CI also runs the docs check.
- Docs now match the code: bot is Node + grammY, jobs run from a 5-minute cron (not pg-boss), ARCHITECTURE 5.2 uses today's stage numbers, S16 and S30 are partial, README lists the partial Must items, the folder tree is real, DEPLOY describes Caddy.

### Fixed
- The cart ignored the mall's promo-code switch for a store; it now refuses the code ("promoOff") as the till does, and reads codes the same way (spaces and case).
- A cart above 100 million so'm (or a line above the database integer) ended in an error page at checkout; the cart now says it is too large.
- A hand-over did not take stock for a product that started being counted after the order was placed.
- An online order whose Click payment was prepared but never completed never expired and kept its stock; such payments close an hour after they expire, and the expiry job takes the oldest orders first.
- ATMOS: an answer "paid" without an amount was accepted; the amount must now match.
- A Payme refund arriving while the store hands the order over could both pass; the refund check now locks the order, so one of them waits and the other is refused (Codex review of PR #9).
- Database: an order is written only for the signed-in customer, a till sale cannot carry a customer (until #94), an order payment must equal the order total, a receipt must match its payment, `product_sync_stock()` is closed to the app role, a key cannot be activated without the store's switch, key events cannot be updated or name another author.
- Secret hook: names with a public prefix inside a word are no longer flagged, NotebookEdit and `.envrc` are checked, unquoted `PASSWORD=` lines are redacted in the prompt log.
- Backup loop and kiosk watchdog fail clearly or back off instead of restarting in a loop; mentor commands point at AGENTS.md section 8.

## 2026-12-21 — R2 screenshots and readable active buttons (1.0.1)
Source: developer, 2026-12-21 ("R2 skrinshotlarini olib readme ga qo'sh")

### Added
- README screenshots for the till (sale and return), staff and pay, sales journal (desktop and phone), customer base and the mall sales overview.

### Fixed
- Selected pills and dark buttons (till payment method, filters, cart, login) showed no text: they used a `text-paper` colour that the theme never defined; they now use `text-surface`.
- Sales journal, customer and mall sales tables: neighbouring columns ran together ("JamiTo'lov"); cells now have horizontal padding.
- The till and reports database tests now delete the stores, users and customers they create.

## 2026-12-21 — R2 complete: reports, customer base, mall overview and the S18 security review (1.0.0)
Source: developer, 2026-12-21 ("8,9,10,11,12,13,14,larni avtomatik ravishda bajar … r2 tugagandan ketin readme ga yoz va merje qil")

### Added
- Cabinet "Savdo jurnali" (F26): every online and till sale for a period (Tashkent days, up to a year) and channel, with items, discount and promo code, payment method, seller and refunds; totals and payment-method and channel shares; CSV download for Excel.
- Cabinet "Mijozlar" (F33): only customers who ordered from this store, with numbers from this store only (orders, purchases, total, last purchase, returns, rating); CSV download only when the mall allows it (canExportCustomers).
- Admin "Savdo hisoboti": sales of every store for a period, online share, refund share and rating; payment-method shares for the whole mall (analytics right).
- Every sales or customer export is written to the audit log with its row count.

### Changed
- Staff, role, pay and PIN changes in the cabinet now need the owner's 2FA code, because the till runs in the owner's session (S18 review).
- A phone typed at the till is no longer linked to a registered customer; linking waits for the customer's own consent (#94, S18 review).
- Stores with the sales switch see "Qaytarishlar" even without online orders, so till returns are visible.

### Fixed
- Parallel SMS code requests for one phone from many addresses could each send a code; the limits are now checked under a lock per phone.
- Two simultaneous "perform" calls for one payment now return the performed transaction instead of failing the second one.
- The pickup-code try limit could be sidestepped by changing the letter case of the order id; there is also a per-store ceiling now.
- The database now refuses a customer session that tries to approve or refund its own return (defence in depth; the app never did it).

## 2026-12-21 — Stage 13: till, store staff and KPI (0.13.0)
Source: developer, 2026-12-21 ("8,9,10,11,12,13,14,larni avtomatik ravishda bajar")

### Added
- Cabinet "Sotuv (kassa)" (F41): scan a barcode or search by SKU or name, a cart with quantities, a whole-percent discount, an optional customer phone, the payment method (cash, Uzcard, Humo, Visa, Mastercard on the terminal, Click QR, Payme QR), the seller and their PIN, then "To'landi".
- "To'landi" writes the sale, its lines, the stock going out and the seller's KPI in one transaction; the same idempotency key (a double click, a retried request) returns the first sale instead of making a second one; two tills selling the last piece get one sale and one "not enough".
- Returns at the counter by receipt number: pick the pieces, a reason, back on the shelf or not, the person's PIN with the "returns" right; card sales are refunded through the terminal, cash and QR sales in cash; the same database over-refund guard as online returns.
- Cabinet "Xodimlar" (F42, F44): four starting roles (seller, cashier, stockkeeper, manager) plus the store's own, with switches (sell, discount and its limit, change price, see cost, receive, count, return, reports, payroll); people with a role, a PIN, pay type (fixed, KPI, both), base salary, KPI percent, monthly plan and bonus; deactivate and PIN reset.
- Monthly pay report: till sales after discount minus that month's returns, the KPI fixed on each sale minus the KPI share of returns, the base salary and the plan bonus; months in Tashkent time.

### Changed
- Returns now point at the sale and its lines (online and till alike); the database money check counts per sale line and sale total.
- A PIN is stored as a salted scrypt hash; 5 wrong tries lock the person for 15 minutes (audited).

## 2026-12-21 — Stage 12: returns and store rating (0.12.0)
Source: developer, 2026-12-21 ("8,9,10,11,12,13,14,larni avtomatik ravishda bajar")

### Added
- Return rules (F24): the mall sets the minimum days and general terms (superadmin, admin "Qaytarishlar"); a store may only make the period longer and add its own terms (cabinet "Qaytarishlar"). The store page shows the rule.
- Return requests: on a collected order the customer picks the lines and pieces, a reason (did not like it, wrong size, defect, other), a description and an optional photo (made smaller in the browser, stored privately without EXIF); a request can be withdrawn while the store has not decided.
- Cabinet "Qaytarishlar": the store sees the requests, accepts the goods (back on the shelf or not) and gives the money back in cash at once, or through the provider for a whole online order (Click: reversal call; Payme: cancel in the Payme cabinet, the webhook closes the return); or rejects with a reason.
- The refund is computed from what was actually paid (discount spread over the lines); the database checks at commit that no line goes back more than it was bought and no order gives back more than its sale total.
- Store rating and reviews (F25): only the customer who collected an order rates it, once; stars alone go live at once, words wait for the mall (admin "Moderatsiya" → "Sharhlar"); the store replies in the cabinet "Sharhlar"; the store page shows the average and the latest reviews.

### Changed
- A Payme cancellation of a collected order is refused unless the store accepted a whole return for it.

## 2026-12-21 — Stage 11: automatic fiscal receipts (0.11.0)
Source: developer, 2026-12-21 ("8,9,10,11,12,13,14,larni avtomatik ravishda bajar")

### Added
- Product receipt fields (F30): package code and VAT rate next to the MXIK code in the cabinet product form.
- Online payment only for goods with all three receipt fields; the cart says so and offers pay-at-pickup instead.
- Payme: the receipt lines ("detail") are sent with the payment check, so Payme issues the fiscal receipt; the lines always add up to the amount paid, discounts included.
- Click: a receipt outbox (`fiscal_receipts`) filled in the same transaction as the payment; the reconcile job sends the lines to Click, retries with growing waits (1 min … 6 h, 8 tries) and fetches the receipt link.
- The customer's order page shows "Open the fiscal receipt" once the link is known.
- Admin "To'lovlar" lists receipts that failed, need the store's own cash register (card window, #92) or are stuck; "send again" and "the store issued it" buttons. The cabinet "Buyurtmalar" page warns the store about the same receipts.

### Changed
- The reconcile job (`npm run payments:reconcile`) also sends due Click receipts.

## 2026-12-21 — Stage 10: customer account, cart, orders and the sales ledger (0.10.0)
Source: developer, 2026-12-21 ("8,9,10,11,12,13,14,larni avtomatik ravishda bajar"; payment methods Click, Payme, Uzcard, Humo, Visa, Mastercard, cash)

### Added
- Customer sign-in on the site by phone and a 6-digit SMS code (F32, #37): no password; codes are stored only as HMACs, live 5 minutes, allow 5 tries and are used once; limits per phone, per IP and for the whole site against SMS pumping. SMS goes through an adapter (log in development, an HTTPS provider in production).
- Cart (F26): "Savatga" with size/colour choice on the store page, one store per order, a cart page with quantities and a promo code; every price, discount and stock state comes from the server.
- Checkout: pickup or delivery (delivery only with online payment, #91), pay online (Payme, Click — Uzcard, Humo; card window — Uzcard, Humo, Visa, Mastercard) or pay at pickup (cash, Uzcard, Humo, Visa, Mastercard, Click/Payme QR).
- Orders hold their stock: 15 minutes to pay online, 72 hours to collect a pay-at-pickup order; then they are cancelled and the stock is freed (the reconcile job).
- "My orders" pages with the status, a pay button, cancel, and a 6-digit pickup code with a QR (derived from the order, never stored).
- Cabinet "Buyurtmalar": open and finished orders, "Ready", hand-over only with the customer's code (5 tries per 10 minutes), the payment method for pay-at-pickup, cancel with a reason, a sound when a new order arrives.
- One sales ledger (`sales`, `sale_items`): every handed-over order becomes one sale with its channel and payment method; append-only for the app (the till joins it in Stage 13).

### Changed
- A Payme/Click payment for an order moves it from "waiting for payment" to "new"; money for an order that already expired or was cancelled is refused, and a refund before hand-over cancels the order and frees its stock.
- The reconcile job (`npm run payments:reconcile`) also expires orders.

## 2026-12-21 — Stage 9: stock ledger and product variants (0.9.0)
Source: developer, 2026-12-21 ("8,9,10,11,12,13,14,larni avtomatik ravishda bajar")

### Added
- Product variants (F40): size, colour, SKU, barcode (EAN check digit), own price and a "few left" limit; every product has one default variant.
- Stock ledger: deliveries (quantity, batch number, purchase price, date), stocktakes (counted number, the difference is recorded with a reason) and corrections; the history shows who did what and when.
- Cabinet "Ombor" page: all variants with free and reserved quantities, "few left" and "out" filters, search by name, SKU or barcode, a phone-camera barcode scanner (where the browser supports it), and per-variant history.
- Database rules: the level never goes below zero and never reserves more than is on hand (two tills cannot sell the last item twice); the ledger is append-only; a repeated delivery form is counted once.
- Visitors see only "in stock / few left / out" per variant, never the numbers.

### Changed
- Once a product's stock is counted, its "in stock" flag follows the ledger (the checkbox in the product form becomes a note).
- A product or store with stock history cannot be deleted (archive or hide it instead).

## 2026-12-21 — Stage 8: store payment connections (0.8.0)
Source: developer, 2026-12-21 ("Tolov usullari klik,payme uzcard,humo visa Mastercard / 8,9,10,11,12,13,14,larni avtomatik ravishda bajar")

### Added
- Cabinet "To'lovlar" page (F22, F31): a store connects its own Payme, Click or ATMOS merchant account in four steps (key → test payment of 1 000 so'm → activate), sees which cards each provider takes (Payme/Click: Uzcard, Humo; ATMOS: Uzcard, Humo, Visa, Mastercard), the webhook address to give the provider, its payments and the key history.
- Key vault: merchant secrets are stored encrypted (AES-256-GCM envelope, master keys `PAYMENT_MASTER_KEYS` with an id for rotation); the browser only ever sees the last 4 characters; versions with one active key, a 72-hour grace for the old key, instant revoke; every change needs a fresh 2FA code.
- Payme Merchant API webhook (`/api/pay/payme/<store>`) and Click SHOP API webhook (`/api/pay/click/<store>`): signature or key check, amounts in tiyin, idempotent repeats, one open transaction per payment (enforced by the database), optional IP allow-lists, rate limits and body caps.
- ATMOS adapter for Visa/Mastercard (ASSUMPTION #89): invoice creation and server-side status checks (the redirect back is never trusted).
- Admin "To'lovlar" page for the superadmin: every store's keys (metadata only) and an emergency revoke; the per-store "payments enabled" switch (off by default) in store permissions.
- `npm run payments:reconcile`: asks ATMOS about pending payments and closes expired unpaid ones.

## 2026-12-20 — Stage 7: analytics, audit log, SEO, production stack (0.7.0)
Source: developer, 2026-12-20 ("analitikadan boshla, a,b,c,d,e, tartib bilan qil va xar bir qismdan song commit push qil")

### Added
- Site and bot analytics (F12): hourly counters without personal data for page views, store cards, searches (and searches with no result), promotion views and contact clicks (phone, Telegram, route, bot), with the visit source (QR, kiosk, bot, search engine, Instagram, Telegram, Facebook, maps).
- Admin "Analitika" page: 7/30/90 days, by day/week/month, sources, top stores, top and not-found searches; an "analytics" section in the roles builder (the analyst role sees it).
- Admin "Audit jurnali" page for the superadmin (F11, S7): filters by action, object, person and date, 50 per page, and a hash-chain check of the whole log.
- SEO and the mall's channels (F28): robots.txt and sitemap.xml per host (3 languages with hreflang), canonical, Open Graph and JSON-LD on store pages, the mall's Instagram, Telegram, Google and Yandex links in the site footer (`MALL_*_URL`).
- Production stack (S17, S27), tested locally, not deployed: `web/Dockerfile` (standalone, user node), `infra/prod` compose with Caddy (HTTPS, header and body-size rules), Postgres on an internal network, encrypted nightly backups with `age` and a restore drill.
- `scripts/smoke.sh`: read-only checks to run after a deploy.

### Changed
- `docs/DEPLOY.md` rewritten as a full runbook: server setup, firewall, first start, releases, post-deploy checks, rollback, backups and restore drill, monitoring.
- Bot links carry `?src=bot` and kiosk QR links `src=kiosk`, so visits are attributed.

### Fixed
- Independent review of Stage 7 (0 critical, 2 high, 3 medium, 4 low): the schema owner's database URL is only in the one-off tools container, and the web container refuses it.
- Backups fail loudly on a broken dump, never prune after a failure and always keep the newest 7.
- The not-found-search cap is counted in its own table; a visitor is limited per store and per search, and IPv6 visitors per /64.
- Top searches are ranked in the database; old counters can be pruned (`site_stats_prune`).
- HSTS on every host; the audit page hides hash/token/secret fields; the chain check is rate-limited.

## 2026-12-20 — Stage 6: Telegram bot (0.6.0)
Source: developer, 2026-12-20 ("6 — Telegram bot · 7 — analitika, audit, ishga tushirish … Shu ishlarni qil")

### Added
- Telegram bot (F7) in `bot/` (Node, grammY): Uzbek Latin, Uzbek Cyrillic and Russian; store search by name, number or category in any script; store card with hours, phone, the route on the site map, the store page and the store's Telegram; current promotions; mall address, hours and contacts; "open the site".
- `/start store-<slug>` from the site's "Open in Telegram" button opens that store's card; `/start qr-<code>` from a sticker shows "you are here" on the map without counting the scan twice (F19).
- Tenant mode (F8, F29): the cabinet's Security page gives a one-time link (15 minutes) that connects the store account to the bot; `/mystore` shows the store's status, completeness and promotions with their review state; `/unlink` and the cabinet button disconnect it.
- Internal API for the bot (`/api/internal/bot/*`): service token, per-Telegram-user rate limit, rights read fresh on every call.
- Bot webhook server with Telegram's secret header check and `/health`; polling mode for development; Dockerfile; CI job for the bot.

### Fixed
- Independent review fixes: tenant commands only in private chats; the cabinet shows which Telegram id is linked; linking from two codes at once no longer errors; internal API body read with a byte cap and a global rate limit.

### Changed
- STAGES: the bot is Node + grammY (decided in #34), not Python.

## 2026-12-20 — Stage 5: screens, ads, kiosk and the kiosk shell (0.5.0)
Source: developer, 2026-12-16 (P3 "0.4.0 0.5.0 0.6.0 0.7.0") and 2026-12-20 (kiosk security requirements, #61)

### Added
- Screens (F34): the ekran. device area; screens are added in the admin panel and paired with a one-time 8-digit code; each device gets its own revocable token; "last seen" for monitoring.
- Screen ads (F34, F36): picture and video upload with the store's name and floor, dates, switch-off; playlists as screen groups.
- Playlist templates (F49): seconds per slot, time window and week days on the Tashkent clock, background colour or background ad, copy a template.
- Offline playback: a Service Worker keeps ads, the page and the playlist; a screen keeps playing and reloads with the server down.
- Kiosk flow (F35): "Qayerga borasiz?" over the ads, on-screen keyboard (Latin and Cyrillic) and categories, the route on the public map from the kiosk's own spot, a QR to continue on the phone (and the bot when set); back to the ads after 60 s.
- Screen statistics (F34, F36): ads shown, kiosk opens, routes per ad and kiosk QR scans per day, ad, screen and store (7, 30, 90 days).
- Night hours (`SCREEN_SLEEP_HOURS`, default 23:00–08:00) and a day/night theme on the Tashkent clock (F37).
- Kiosk shell (F47): `infra/kiosk` sets up Ubuntu 24.04 LTS as a locked kiosk — Chromium in kiosk mode under cage, started by systemd, restarted on crash, watchdog, only the screen site allowed, no terminal or settings, automatic security updates.
- On-screen keypad for the pairing code; screen pages block long-press menus, selection and zoom.

### Changed
- Switching a screen off in the admin panel also disconnects its devices; it is paired again with a new code.

### Fixed
- Light text on the light map panel in the night theme.
- Independent review fixes: a device counts only the ads of its own playlist, kiosk events only from a kiosk, and no hourly counter can pass what a screen can show; QR links check the per-address limit first; a flood of new keys no longer resets other rate limits; at most two ad uploads are read at once.

## 2026-12-20 — Stage 4: roles builder, invitations, promotions, promo codes, QR points (0.4.0)
Source: developer, 2026-12-16 ("Stage 4 B (promokod), keyin C va D, mustaqil review va 0.4.0 relizi (tag bilan)")

### Added
- Roles builder (F48): the superadmin creates roles with sections (catalog, moderation, map, promotions → none / view / edit); built-in content manager and analyst roles.
- Staff and roles page: move staff between roles, switch access off (their sessions end at once).
- One-time staff invitation links (72 h, hashed token); the invited person sets a password with a button, then turns on 2FA.
- Promotions (F6): stores promote their own products with a banner and dates; mall campaigns across stores; mall review for stores under review; ended promotions disappear on their own (RLS); site list, detail page and a strip on the store page.
- Promo codes (F27): store and mall codes (percent or sum, dates, limit, link to a promotion); till check and use in the cabinet; admin list with uses and discount given; the database holds the limit under concurrent use.
- QR points (F15a, F19): printed `/q/<code>` links open the map with "You are here", the bot or a choice page; per-sticker counters (today, 7 and 30 days, site / bot), 30-day chart and a printable SVG sticker.
- `SITE_ORIGIN` setting for the address printed on QR stickers.

### Changed
- Photos must have a long side of at least 1600 px (developer answer #58).
- Mall campaigns and promo codes need the new "promotions" role section; existing roles got their catalog level.

### Fixed
- Server action redirects on admin. and kabinet. opened the public site page (the proxy now reads X-Forwarded-Host, only for our own hosts).
- Site home cards for the map and promotions linked to "soon".
- Independent review fixes: QR scans counted per phone (cookie) instead of per IP, preview robots ignored; a promotion hidden by the mall cannot be re-published by the store; a promo code cannot link to another store's promotion; the redemption setting cannot be faked by a session; invite links are checked before the password hash.

## 2026-12-15 — Stage 3: map editor, public map, routes, phone QR, interior photos (0.3.0)
Source: developer, 2026-12-15 ("Demo xarita yetarli, decisions.md ga yoz va 0.3.0 relizini boshla")

### Added
- Map document schema with plane geometry and pre-publish checks: unlinked, overlapping and corridor-detached zones.
- Map versions in the database: draft, save with a revision check, publish by the superadmin only, open a draft from an old version, audit.
- Admin map editor: floors, building outline, zones (rectangle, polygon), lifts, stairs, escalators, markers, corridor network, undo/redo, scale in metres, north.
- Demo pilot map seed (`npm run demo:map`): 3 floors with invented stores, created as a draft for the superadmin to check and publish.
- Public interactive map: floor switcher, store panel with logo, number, products and interior photos, pinch zoom on the phone, category by floor (F50).
- Multi-floor route (Dijkstra) through lifts, stairs and escalators: up to 2 variants, plain-language steps with side, metres and minutes, "only lift" option.
- "Telefonga olish" QR in the route panel: `/map?store=…&from=…[&lift=1]` opens the same route on the phone by itself.
- "Telegramda ochish" button on the store page and the map panel (`t.me/<bot>?start=store-<slug>`), hidden while `TELEGRAM_BOT_USERNAME` is empty.
- Store interior photos (F51): up to 6 per store in the cabinet, mall review in the admin queue, a gallery in the map panel; RLS and a guard trigger in the database.

### Changed
- Roles builder and staff invitations (Stage 3E, F48) move to the next release.
- Admin photo strip takes an aspect ratio, so interior photos are shown 4:3 instead of cropped to 4:5.

### Fixed
- `/health` reported 0.1.0 after the 0.2.0 release: the version now comes from the root `VERSION` file.
- docs_check hook warned on "git commit" inside grep or echo text and missed commits whose heredoc held an apostrophe; it now reacts only to real git commit/push, in Bash and PowerShell.
- Independent review of the map: the store page no longer loads the whole map; four low findings fixed.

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


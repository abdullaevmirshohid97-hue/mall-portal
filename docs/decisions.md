# Decisions

Every decision someone could question later: a library, database, architecture,
hosting, data format, or an approach tried and rejected. Newest first.
Never edit an old entry: add a new one that supersedes it and say so.

<!--
## YYYY-MM-DD — <the decision, one line>
Why: <the reason, with the number or evidence that settled it>
Rejected: <alternatives and why not>
Revisit when: <the condition that would change it>
-->

## 2026-12-27 — Design v8 "Lola" replaces v2 (site) and v3 (work screens): one token set, Nunito
Why: The developer asked for a different style and picked "Lola" from four concepts (Registon, Bozor, Galereya, Lola; renders in `docs/screenshots/design-v8-variants.png`). One token set in `globals.css` now serves the site, kiosk, cabinet and admin, which the 2026-12-14 entry asked for "when the public site is redesigned". Colours were checked for contrast: ink 15.8:1, secondary 6.1:1, small labels 4.5:1 on the background, white on violet 6.9:1, white on sale orange 5.2:1, night text 6.1:1 or more. Nunito has full Cyrillic and tabular digits by default, so the work screens keep aligned numbers without Inter. Old class names (`.glass`, `coral`, `saffron`, `lapis`, `chrome`) stay and point at the new colours, so the change is mostly CSS; black active pills became `bg-primary`.
Rejected: Registon (Uzbek ornament, gold and lapis), Bozor (bold market colours), Galereya (quiet gallery, serif): the developer chose Lola; keeping v2 and v3 side by side (two looks for one brand); frosted glass (blur is slow on cheap phones and kiosks, and white cards read better in daylight).
Revisit when: real users or the mall's brand book ask for other colours, or the floor map's paper look clashes with Lola (planned next step).

## 2026-12-27 — The wrongly placed tag v1.4.3 stays; the release is 1.4.4
Why: The tag was already pushed and the server had built images named 1.4.3 from it. Moving it would leave two different codes under one name, and deploy.sh would reuse the old images.
Rejected: deleting and re-creating the tag (every clone that has it keeps the old one).
Revisit when: never; a number is not reused.

## 2026-12-27 — Deploys are one script run on the server by hand, not automatic from CI
Why: The developer asked for one clear script. It holds the order that matters (backup before migration, health check, going back by itself) so no step is forgotten. Tried on the server: an unknown version is refused, a version that did not answer correctly was replaced by the old one.
Rejected: deploying from GitHub Actions on every tag (needs a root key of a server with other live projects in GitHub); a panel such as Dokploy or Coolify (it wants to own ports 80 and 443).
Revisit when: the portal has its own server; then CI can deploy with a limited user.

## 2026-12-27 — The test server gets its own low limits (docker-compose.small.yml) and builds images itself, capped
Why: The VPS has 1 CPU and about 2 GB of free RAM beside other live projects. Docker refuses the normal web limit (1.5 CPU) there. Sending 1 GB of images from the developer's computer ran at 45 KB/s (over 6 hours), so they are built on the server in a builder limited to 0.6 CPU and 1.7 GB; it took under 10 minutes and the neighbours kept answering.
Rejected: raising no limits at all (a busy portal could starve the neighbours); an image registry (one more account and secret for a test server).
Revisit when: the portal moves to its own server in Tashkent (normal limits), or releases become frequent (build in CI, pull from a registry).

## 2026-12-24 — A wrongly connected outer proxy closes the site (503) instead of guessing who the visitor is
Why: Codex found (PR #15) that with an outer proxy in its own Docker network the trusted gateway never matched, so every visitor got the proxy's address and one shared SMS limit; nothing showed it. Reproduced with containers. Now such a proxy joins a "front" network with one fixed address, only that address is believed, and any other wiring is refused with a message. `infra/prod/test-shared-proxy.sh` checks both layouts with the real compose files, in CI too.
Rejected: trusting all private addresses again (another container could forge a visitor); trusting the outer proxy's whole network (the same); a warning in the log only (nobody reads it before the first complaint).
Revisit when: the portal gets its own server (Caddyfile, no outer proxy).

## 2026-12-24 — The test domain is mall.karopka.uz, not mall.korobka.uz (corrects the entry of 2026-12-23)
Why: The voice message of 2026-12-23 was written down as "korobka.uz", which is somebody else's live site; the developer's domain is karopka.uz. It stays free for other projects, so the portal uses only names under mall.karopka.uz.
Rejected: karopka.uz itself with admin., kabinet. in front (shorter, but the domain is needed for other projects).
Revisit when: the portal moves to the customer's own domain.

## 2026-12-24 — Independent review of 1.1.0-1.4.0 before the first deploy: 0 critical, 1 high, 3 medium, 9 low, 3 nits
Why: AGENTS.md asks for a fresh review before customer data and public endpoints ship. A separate agent got the diff v1.0.3..v1.4.0 and no conclusions of ours; it probed the database as db_app and ran the proxy file. (H1) purchase page crashed on a hidden store. (M1) an SMS outage burned approved messages. (M2) site-wide SMS limit off by default. (M3) forged visitor address behind some outer proxies. L1-L9 in CHANGELOG 1.4.1. All fixed with tests, except below.
Accepted: (M2) the site-wide limit stays off by default, as the developer asked on 2026-12-23; instead there is a daily limit per phone and a warning in the admin. (L5) the audit log keeps a store's rejection note written before an erasure: it is append-only by design. (Nit) erasure asks for the last 4 digits, not an SMS code.
Rejected: treating a 5xx answer of the SMS provider as "not sent" for promo messages (somebody could get the same one twice; a run stops after 3).
Revisit when: real SMS costs or an attack show that the site-wide limit is needed.

## 2026-12-24 — Promo messages: own opt-in, approval by the mall, at most once, monthly SMS number per store (F33, S30)
Why: PRD F33 wants promo messages with a way out. An advertisement by SMS costs money and annoys people, so: only customers who switched it on; a store reaches only its own customers; the mall reads each text; no links in the text (fraud looks like that); a message is marked "sending" before it leaves and never repeated. The unsubscribe link carries a signed customer id and works after a button press, so link previews change nothing.
ASSUMPTION (#96): 9:00-21:00, one message per store a day, SMS off until the superadmin sets a number.
Rejected: sending to every registered customer without asking (the sign-in consent text covers orders only); retrying failed messages (somebody would get the same one twice).
Revisit when: the lawyers answer about advertising consent (#36, #38), or Eskiz needs each promo text approved in its cabinet.

## 2026-12-24 — Extra order steps only inform; money and stock follow the five statuses (F23)
Why: The superadmin wants the process configurable per store. Payment, expiry, refund and hand-over code depend on `orders.status`, reviewed several times. A separate `step` column gives stores their own process without touching those rules; the database allows a step only in the right status, forward, and only if the store uses it.
Rejected: free status names per store (every money rule would have to understand them).
Revisit when: a step must do something (send a message, hold a courier's code).

## 2026-12-24 — Serial numbers are optional and live beside the stock ledger (F40)
Why: Most goods have none. A number is entered with its delivery and marked sold on the sale line; a partial unique index lets one unit be in one open sale only. The quantity ledger stays the single source for "how many".
Rejected: one ledger row per unit (thousands of rows for socks); making numbers required (stops the counter when a label is torn).
Known gap: an online order's hand-over does not ask for numbers yet (TODOS).
Revisit when: a store sells mainly numbered goods (phones), then make them required per product.

## 2026-12-24 — Pay report files: our own small .xlsx writer, PDF through the browser's print window
Why: The report is one table. An .xlsx with one sheet is six short XML files in a ZIP, about 100 lines with Node's zlib, checked by opening it with openpyxl. Text cells cannot become formulas. The browser already makes a PDF with the right fonts for all three scripts.
Rejected: exceljs / SheetJS (large dependencies for one table); a server PDF library (fonts for Cyrillic to ship, more code in the image).
Revisit when: a report needs several sheets, charts, or a PDF that is sent by e-mail without a person.

## 2026-12-24 — A category KPI percent is stored on the sale line; the database checks the KPI amount at commit
Why: A percent can change tomorrow, what was sold must not. The discount is shared by line price, each percent group is rounded down. The exact rule needs the lines, so it is a deferred constraint trigger; the row check keeps only the bounds.
Rejected: computing pay from today's percents (changes past months); a percent on the product (it belongs to the person).
Revisit when: stores want percents per product or per brand.

## 2026-12-24 — A till sale is linked to a customer only by a one-time code from the customer's phone (#94)
Why: The S18 review removed linking by a typed phone: anybody could type any number. The customer makes an 8-digit code on their page (5 minutes, one use, HMAC in the database); the till uses it inside the sale's transaction, and a trigger refuses a customer on a till sale without a code used in that same transaction, even if the app has a bug.
Rejected: an SMS code at the till (costs money for each sale and takes time at the counter); the Telegram user as proof (the bot is not live yet; it can be added as a second way to get the same code).
Revisit when: the gift card (Stage 16, #55) comes: a card number is another way to identify the customer.

## 2026-12-24 — Erasing a customer keeps the row and the sales, without the person (S16)
Why: Sales, receipts and refunds are accounting records and stores need their totals. The row keeps only an id; phone, name, addresses, order notes, review words, return texts and photos go. Old backups hold the data until they expire (14 days).
Rejected: deleting rows (breaks the ledger); refusing erasure to anyone who bought something (no real customer could then be erased).
Revisit when: the lawyers name a minimum time for keeping personal data of buyers (#36, #38).

## 2026-12-24 — SMS limits are the superadmin's settings; the site-wide limit is off by default
Why: Developer's wish on 2026-12-23 ("better remove the SMS limits, or per store; the superadmin sets them"). A sign-in code belongs to no store, so the settings are per phone, per address and for the site. The limit per phone stays at 1-20: without it one person can be flooded and the mall pays for each message.
Rejected: no limits at all (one script could spend the whole Eskiz balance in minutes).
Revisit when: real SMS costs are known, or an attack from many addresses happens (then set the site-wide limit).

## 2026-12-23 — Test server: a shared Hostinger VPS in Germany, mall.korobka.uz, behind the server's own proxy (supersedes "separate VPS" of 2026-12-14 for the test only)
Why: Developer's answers to #95: the VPS holds other projects and has plenty of room; the domain is korobka.uz with subdomains, for the test; after the test the portal moves to Tashkent. korobka.uz itself serves a live WordPress site on another server (checked 2026-12-23), so only names under mall.korobka.uz are used. Ports 80/443 belong to the server's proxy, so our Caddy listens on a private address and trusts X-Forwarded-For only there. Rehearsed locally with an outer Caddy: smoke test, spoofed addresses, backup and restore.
Rejected: taking over ports 80/443 (breaks the other projects); dropping our Caddy (its rules would have to be copied into a proxy we do not own); separate host for customers (they sign in on the site itself, with their own cookie; the cart must stay on one host).
Revisit when: moving to Tashkent (own server, `Caddyfile`), or the other projects need the resources.

## 2026-12-23 — SMS provider: Eskiz.uz, through a small adapter without an SDK
Why: Developer's choice (#37). Two HTTP calls (sign in, send) do not need a dependency. The token is kept in memory and renewed after 25 days or a 401.
Rejected: a third-party package (unofficial, one more thing to trust with a password).
Revisit when: more than one app server runs, or Eskiz limits parallel sign-ins.

## 2026-12-23 — Analytics rows are bounded per day: 20,000 new buckets, the overflow goes to coarse rows (PR #8)
Why: `/api/e` is public, and the bucket key (hour, kind, source, store, term) allowed 3,000 x 24 x 2 x 10 = 1.44 million rows a day. Checked on 2026-12-23 against the dev database: 70,000 calls with different keys opened 20,002 rows, in a transaction that was rolled back.
Rejected: only stricter rate limits (they count per address, a distributed caller has many); no breakdown at all (the mall wants stores and search terms).
Revisit when: a real busy day comes near 20,000 buckets (#87), then raise `site_stat_bucket_cap()`.

## 2026-12-23 — Phase 5 server: the Hostinger VPS the developer already bought, demo data only until the lawyers answer #36
Why: Developer's decision on 2026-12-23 ("Hostingerdan server olganman, o'shanga o'rnatamiz"). It is already paid for, so the demo (5B) does not wait for a new provider. ASSUMPTION: it is a separate VPS used only by the mall portal, as decided on 2026-12-14 (#95 asks the developer to confirm). ASSUMPTION: the server is outside Uzbekistan, so it holds no real customer data until the lawyers confirm #36.
Rejected: a Tashkent VPS for the demo (the research recommendation of 2026-12-22; it would cost extra while a paid server is idle). It stays the proposal for the customer's production server (#88).
Revisit when: the customer chooses the production server (#88), the lawyers answer #36, or the VPS turns out to be shared or too small.

## 2026-12-21 — Store switches for money and customer data need the superadmin's fresh 2FA code
Why: ARCHITECTURE 5.0 asks for step-up on "kalit, ruxsat, rol o'zgarishi"; since R2 the permission matrix holds paymentsEnabled, canManagePayments, canViewSales and canExportCustomers, so a stolen admin session could open every customer's phone to a store. The four-angle review (2026-12-21) found only payment keys and till staff had step-up.
Rejected: step-up for every permission change (content switches are routine and change often); no step-up (one stolen session is enough).
Revisit when: admin sessions get a shorter life or device binding; also apply the same to admin staff role changes (TODOS).

## 2026-12-21 — A Click-paid order that cannot be fulfilled is refunded by Click reversal from the cabinet; Payme in its own cabinet; ATMOS by hand
Why: before, a paid online order could not be cancelled at all for Click and ATMOS, so its stock stayed reserved forever and the customer's money had no way back in the app. Click has a reversal call we already use for returns; Payme's cancel arrives by its webhook.
Rejected: cancelling without refunding (the money would stay with the store); ATMOS reversal now (no sandbox, #89).
Revisit when: ATMOS sandbox access arrives (#89).

## 2026-12-21 — The database refuses cross-store and foreign-customer links (orders, sales, payments, receipts)
Why: the R2 rule "kod xato qilsa ham baza ushlaydi"; the review showed a store context could insert an order or sale for any customer and then read that customer's phone, or a payment for another total. Policies and BEFORE INSERT triggers now hold it (migration 20270104090000). A till sale carries no customer for the app role until customer consent exists (#94).
Rejected: app-only checks (one bug away from a leak).
Revisit when: #94 (customer consent at the till) is built: relax the till rule in a new migration.

## 2026-12-21 — Background jobs run as a 5-minute host cron (payments:reconcile: provider reconcile, order expiry, fiscal outbox), not pg-boss (supersedes the pg-boss part of the 2026-12-14 stack decision)
Why: the code never added pg-boss (no dependency in `web/package.json`); the only scheduled work is `web/scripts/payments-reconcile.mts`, which asks ATMOS about pending payments, expires unpaid (15 min) and uncollected (72 h) orders, and sends the Click fiscal outbox with retries. `docs/DEPLOY.md` runs it from the host every 5 minutes as the `payments` compose service. Retry state lives in the database (`fiscal_receipts` attempts), so a missed run only delays work; promotions and promo codes expire by date filters at read time and need no job. The architecture doc still described a pg-boss worker; corrected to match the code.
Rejected: pg-boss worker (one more always-on process for three short tasks every 5 minutes); Redis + BullMQ (extra service to run and back up, as in the 2026-12-14 entry).
Revisit when: a job needs to run more often than every 5 minutes, takes longer than the cron interval, or there are many independent jobs (e.g. the F20 30-day reminder, promo messages for F33) — then add a queue such as pg-boss.

## 2026-12-21 — S18 independent review of payments, auth, orders, refunds, till and reports: 0 critical, 0 high, 1 medium, 5 low — all fixed
Why: AGENTS.md 7 and S18 ask for a fresh-session review of money and auth code before release. The reviewer got the file list only. Medium: the shared till session could change pay, discount limits and colleagues' PINs → staff page writes now need the owner's 2FA code. Low: OTP limits raced under parallel requests (advisory lock per phone); double perform answered an error (conditional update + payment row lock); pickup-code limit keyed on a case-sensitive id (lower-cased + per-store ceiling); typed phone linked any registered customer (link removed, `customer_by_phone` dropped); database let a customer session approve its own return (`returns_customer_guard` trigger). Each fix has a test. Checked and dropped: cancel/create race, perform expiry, empty IP allowlist, Click error field, Click double reversal, revoke without canManage, till PIN brute force, open redirect.
Rejected: shipping 1.0.0 with the medium open (a cashier could raise their own KPI).
Revisit when: staff get their own logins (#94) — then the 2FA step on the staff page may become a role right.

## 2026-12-21 — A store reads its customers only through store_customers(), a SECURITY DEFINER function that checks the store
Why: F33 says a store sees only its own customers and numbers from its own sales. RLS on `customers` lets in only the mall and the customer; opening it to stores would show every customer of the mall. The function takes one store id, refuses it unless it is among the caller's stores (`app_store_ids()`), and counts orders, sales, returns and reviews of that store only. The test calls it with another store's id and expects a refusal.
Rejected: an RLS policy "customer has an order in one of my stores" (the store would then see the whole row, and any new column, for customers it shares with others — and it still could not count only its own sales); copying customers into a per-store table (two sources of truth).
Revisit when: stores get subscribers who never bought (F33 "obuna bo'lgan") — they join the function's base set.

## 2026-12-21 — Exports are CSV (UTF-8 with BOM) with formula-injection escaping, not .xlsx
Why: CSV opens in Excel and LibreOffice, needs no library and streams easily; the BOM makes Excel read Cyrillic. Any text cell starting with = + - @ tab or CR gets a leading apostrophe (OWASP CSV injection advice), so a customer named "=HYPERLINK(…)" stays text; numbers stay numbers. Customer export needs the mall's canExportCustomers switch and every export (sales and customers) is written to the audit log with its row count.
Rejected: .xlsx via a library (extra dependency in the server bundle, same injection risk in formulas); no export (F26 asks for it).
Revisit when: stores ask for formatted workbooks (several sheets, totals).

## 2026-12-21 — Store staff have no web login yet; the till runs in the owner's cabinet session and every sale or return needs the person's PIN
Why: F44 asks for sellers with permissions, but a second kind of web account (invites, 2FA, sessions per seller) doubles the auth surface right before the S18 review. A PIN per person (salted scrypt, 5 tries then 15 minutes locked) still tells who sold what, which KPI needs, and the till never shows cost or pay. ASSUMPTION #94.
Rejected: one shared till login (no per-seller KPI); full staff accounts now (more auth code to review; the desktop app in R3 is the natural place for it).
Revisit when: stores want sellers to work on their own devices, or the desktop app (Stage 15) brings device login.

## 2026-12-21 — A till sale is made idempotent by a client key with a unique index; KPI is fixed on the sale row
Why: a slow network makes cashiers press "To'landi" twice; the till sends one random key per cart, a partial unique index on (store_id, idem_key) lets only one sale exist, the loser answers with the first sale. KPI percent and amount are written on the sale (a CHECK keeps `kpi_uzs = floor(total × pct / 100)`), so changing a seller's percent later does not rewrite past months; returns take back the KPI share at the sale's percent.
Rejected: disabling the button only (a retry after a timeout still doubles); computing KPI at report time from the current percent (history changes).
Revisit when: offline sales arrive (#62) — the key then comes from the device queue.

## 2026-12-21 — Returns point at sales (supersedes part of "Return money rules live in the database")
Why: the till has no order; making `returns.sale_id` and `return_items.sale_item_id` the anchor lets online and till returns share one deferred money check (per sale line, per sale total) and one advisory lock per sale. `order_id` stays for online returns.
Rejected: a second returns table for the till (two guards to keep in step).
Revisit when: exchanges (swap one size for another) are added as one operation.

## 2026-12-21 — Return money rules live in the database (deferred constraint trigger), not only in the service
Why: a refund is money leaving the store; the service computes the amount, but two requests at once or a bug could pass more than was paid. A deferred trigger checks at commit that each return equals the sum of its lines, no line goes back more than bought, and all live returns of an order stay within its sale total; an advisory lock per order makes two requests queue so the second sees the first. Tests insert an over-refund straight into the table and it is refused.
Rejected: service-only checks (one bug = money lost); a CHECK constraint (cannot look at other rows); SERIALIZABLE isolation for every request (retries everywhere for one rare case).
Revisit when: returns also come from the till (Stage 13) — the same tables and checks must be used there.

## 2026-12-21 — A part of an online order is refunded in cash; only a whole online order goes back through the provider
Why: Payme's merchant API cancels a whole transaction (CancelTransaction), and the Click reversal we know of is for the whole payment too; a partial refund through them is not documented for our integration. The store's "provider" option appears only when the return is the whole paid amount and the only live return of the order. ASSUMPTION #93.
Rejected: partial provider refunds (not in the APIs we use); refusing partial returns of online orders (customers lose a right the law gives them).
Revisit when: Payme/Click confirm partial refunds for merchants, or the mall prefers card transfers for parts.

## 2026-12-21 — Reviews: one per collected order, stars publish at once, words wait for the mall
Why: F25 says only buyers rate. Tying the review to a picked-up order (unique order_id, trigger checks owner and status) makes fake reviews need a real purchase. Words can insult or advertise, so they wait for moderation; stars carry no text risk. The store may only reply (the trigger blocks it from changing status or stars). ASSUMPTION #93.
Rejected: reviews by any signed-in customer (fakes); moderating stars too (slow, nothing to check); letting the store hide reviews (conflict of interest).
Revisit when: the mall wants edits of a review, or review volume makes manual moderation too slow.

## 2026-12-21 — Fiscal receipts go through an outbox table written in the payment's transaction; a worker sends them with retries
Why: the tax receipt must not be lost when the provider's fiscal API is slow or down, and the payment webhook must answer the provider within seconds. The row is written together with "paid" (same transaction), so a paid order without a receipt row cannot exist; the worker claims a row before sending, so two runs do not send twice. Waits grow 1, 2, 4 … minutes up to 6 h; after 8 tries the row is "failed" and shows on the mall's list.
Rejected: calling Click inside the webhook (a timeout there would make Click repeat the payment request); a message queue service (one more server for a few hundred receipts a day).
Revisit when: receipts per day grow past what a 5-minute cron handles, or Click offers a webhook for receipt results.

## 2026-12-21 — No online payment for goods without MXIK, package code and VAT; pay-at-pickup still works
Why: Payme and Click refuse or fail a receipt without these fields, and an online sale without a receipt breaks the law (F30). At the counter the store's own cash register prints the receipt, so pay-at-pickup does not need our data.
Rejected: blocking the product from the site entirely (stores fill MXIK gradually; the catalogue must still work); sending receipts without the fields (the provider rejects them).
Revisit when: the mall makes the fields mandatory for publishing (#92).

## 2026-12-21 — Site customers sign in with a phone number and a one-time SMS code, with limits per phone, IP and site
Why: a phone number is what a pickup counter and a delivery need anyway, and Uzbek shoppers expect it (#37). An SMS costs money, so an open "send code" endpoint is an SMS-pumping target: 3 codes per phone per 10 min, 1 per minute, 10 per IP per hour, 300 per hour site-wide; 5 tries per code, counted atomically before comparing; codes are HMACs, single use.
Rejected: Telegram login only (not every shopper has it, and the bot is not created yet, #80); email + password (few use email here, passwords get reused); no account (anyone could see or cancel an order by its number).
Revisit when: the SMS provider and its price are known (#37), or the bot is live and Telegram login can be offered next to SMS.

## 2026-12-21 — The pickup code is an HMAC of the order id, never stored; the order number is not a secret
Why: the 6 digits prove at the counter that the person is the customer. Derived with a server key, they cannot be read from a database dump, and they need no column to protect. Tries are limited (5 per order per 10 min), so 1 in 200 000 is the best guess.
Rejected: storing the code (one more secret in the database and backups); using the order number (it is shown in URLs and to the store).
Revisit when: hand-over moves to a scanned QR with a signed token (Stage 13 till).

## 2026-12-21 — An order holds stock at checkout (15 min online, 72 h pay-at-pickup); every hand-over writes one row in an append-only sales ledger
Why: without a hold two customers pay for the last jacket; the hold goes through the same stock ledger (reserve/release/fulfil) so the "never below zero" rule from Stage 9 covers orders too. The sales ledger (`sales`, `sale_items`) is the one table that reports, KPI and returns will read; the till (Stage 13) writes to it the same way.
Rejected: reserving only after payment (the item can be sold at the till while the customer pays); a sale row per payment (pay-at-pickup orders have no payment row); editable sales (a report could be changed after the fact).
Revisit when: stores ask for longer or shorter holds (#91).

## 2026-12-21 — Delivery only with online payment; pay-at-pickup only at the counter
Why: cash on delivery needs a courier who carries money and a way to record it, which no store has described yet (#91). Online payment confirms the order before anyone travels.
Rejected: cash on delivery (no courier flow, high no-show risk).
Revisit when: a store runs its own couriers and asks for it (#91).

## 2026-12-21 — Stock: an append-only ledger plus a trigger-kept level with CHECKs, not a quantity column the app edits
Why: two tills and an online order can touch the same last item within a second. The level row is
updated under a row lock by one trigger, and `CHECK (on_hand >= 0 AND reserved <= on_hand)` refuses the
second sale (tested: two parallel sales of the last item → exactly one succeeds). The ledger answers
"where did 3 shirts go?" with who, when and why. The app role cannot write levels or change history.
Rejected: `products.quantity` edited by the app (lost updates, no history); computing the level by summing
the ledger on every read (slow on the site, same race on the write side).
Revisit when: one store passes ~1 million movements a year; then add monthly snapshots for reports.

## 2026-12-21 — Payment keys: envelope encryption with a master keyring in env, 2FA step-up for every key change
Why: a store's merchant secret can move money back (refunds), so a database dump alone must not reveal it.
Each secret gets its own data key (AES-256-GCM), wrapped by a master key from `PAYMENT_MASTER_KEYS`; the
AAD binds the ciphertext to its store and provider, so a copied row does not work for another store.
Changing, activating or revoking a key asks for a fresh TOTP code (5 tries a minute, a code works once).
Rejected: plain columns (a backup leak = every store's key); a cloud KMS (no Uzbek-region KMS, adds a
dependency for one table); pgcrypto in SQL (the key would travel in queries and logs).
Revisit when: a hosting provider with an HSM/KMS in Uzbekistan is chosen, or more than one app server holds the keyring.

## 2026-12-21 — ATMOS card payments are confirmed by our server asking ATMOS, not by a callback
Why: ATMOS's callback signature algorithm is not in the public docs we could read (RESEARCH 2.4), and a
redirect back to our site proves nothing. The cabinet's return page and `payments:reconcile` call
`/checkout/invoice/get` with the store's key and accept "paid" only when the amount matches.
Rejected: trusting the success redirect (forgeable); an unsigned callback (forgeable).
Revisit when: ATMOS gives us its callback signature in the sandbox; then add the callback and keep polling as a fallback.

## 2026-12-21 — The payment tables are append-only for the app; store deletion is blocked while it has payment history
Why: money history must outlive mistakes. `db_app` has no DELETE or TRUNCATE on the four payment tables,
triggers allow only forward status moves, and store foreign keys are `ON DELETE RESTRICT`
(the cabinet's "delete store" says "has payments" instead).
Rejected: soft delete flags (a bug can still flip them); cascading delete (wipes the audit trail).
Revisit when: data retention rules from the lawyers (#88) require deleting old payment rows; then only the owner role does it, by script.

## 2026-12-21 — R2 order: payments 8, stock 9, orders + one sales ledger 10, receipts 11, returns 12, POS 13, reports 14 (1.0.0)
Why: developer accepted the proposal (2026-12-21). Online orders must reserve stock, so the stock ledger
(old 12A) comes before orders; online orders and till sales write one `sales` ledger from the start, so
reports (old 13) only read it. Payment methods set by the developer: Click, Payme, Uzcard, Humo, Visa,
Mastercard (cash at the till). Payme's docs name only Uzcard and HUMO, so Visa/Mastercard get a third
adapter, ATMOS (one window for all four card types, no bank account needed; Octo needs an Octobank
account) — ASSUMPTION #89. The desktop app (R3) moves from Stage 14 to Stage 15.
Rejected: the old order (orders before stock: a temporary stock flag to be rewritten in Stage 12);
separate online and till sales tables (reports would merge two shapes); Octo as the Visa/MC default.
Revisit when: #89 is answered (another Visa/MC provider), or the lawyers' answer (#31, #36) changes what we may take online.

## 2026-12-20 — Stage 7 independent review: all 2 high, 3 medium and 3 of 4 low findings fixed before 0.7.0
Why: a fresh review agent read the Stage 7 diff (0 critical, 2 high, 3 medium, 4 low, 3 nit). Fixed:
H1 the schema owner's URL (MIGRATION_DATABASE_URL) is now only in `tools.env`; the web image sets
`POYTAXT_CONTAINER=web` and its database client throws if it sees that variable (checked: the image
answered /health 500 with it set). H2 `backup.sh` uses `pipefail`, rejects a dump under 4 KB, prunes
only after a good backup and always keeps the newest 7 (checked: bad password → exit 1, nothing
deleted; 10 old files → newest 7 kept). M1 the "term cap" is counted in a separate
`site_stat_terms(day, term)` table, not by scanning `site_stats`, and per-IP limits (10/min per
store, 10/min searches) stop one visitor from filling it. M2 IPv6 clients are limited per /64, and
DEPLOY.md says no AAAA record unless Docker IPv6 is on. M3 top terms are ranked in SQL (`take 20`);
`site_stats_prune(days ≥ 90)` for monthly cleanup. L1 the report says the counts are unverified.
L2 HSTS (1 year, subdomains, no preload). L3 the audit page hides hash/token/secret/password/otp
fields. L4 the chain check is limited to 3 a minute per person. Nits: the stat key no longer
depends on DateStyle (`to_char`), robots also closes root `/q/ /k/ /qr/`, terms are cut by code point.
Rejected: shipping 0.7.0 with H1/H2 open (they are about the server, which does not exist yet, but
the stack files would be copied as they are); making the chain check a POST form (a GET with a rate
limit is enough for one superadmin).
Revisit when: the real server exists (redo the X-Real-IP and IPv6 checks there), or L1 matters for
money (store reports to tenants would need verified counts, e.g. server-side render counts).

## 2026-12-20 — Production stack written and tested locally, not deployed: standalone image, Caddy, internal data network, age-encrypted backups
Why: The developer asked for no server deploy until they say so, only DEPLOY.md (2026-12-16); a deploy guide nobody has run is a guess, so every piece was run locally instead. `web/Dockerfile` builds a standalone Next server (344 MB, user `node`, HEALTHCHECK) and a `tools` image for migrations and the first superadmin; it ran against the dev database (`/health` ok, host routing ok). Caddy (decided 2026-12-14, #35) gets certificates itself and sets `X-Real-IP` / `X-Forwarded-Host` (a spoofed host was ignored in the local test), closes `/api/internal`, and caps bodies (2 MB default, 32 MB photos, 100 MB ads). Only the proxy publishes ports; the database sits on an `internal: true` network (Docker bypasses ufw for published ports, so not publishing is the real firewall). Backups: nightly `pg_dump` + media, encrypted with `age` to a public key, so a stolen server or backup copy does not leak the data; `restore-check.sh` restores the newest dump into a scratch database and verifies counts and the audit hash chain (run locally: ok). Resource limits per container (S27).
Rejected: nginx + certbot (more moving parts for the same result); `pg_dump` without encryption (backups usually leave the server); a managed database (cost, and data location #88 is open); running migrations on web start (a failed migration would crash-loop the site; a separate `tools` run stops the release instead).
Revisit when: the developer starts Phase 5 (pick the VPS, #88), traffic needs a second app server (then the in-memory rate limiter moves to Postgres/Redis), or media outgrows the disk (S3-compatible storage).

## 2026-12-20 — SEO and channels: robots.txt and sitemap.xml as per-host route handlers, JSON-LD, channel links from the environment
Why: One app serves four hosts (site, admin, kabinet, ekran), and the proxy skips paths with a dot, so `/robots.txt` reaches the app on every host: a plain route handler reads the host and opens only the site to search engines (the others get `Disallow: /`, and `/sitemap.xml` is 404 there). The sitemap lists home, directory, map, promotions, every published store and live promotion in three languages with hreflang (cy -> `uz-Cyrl`; "cy" alone would mean Welsh). Store pages get a canonical link, Open Graph and schema.org `Store` JSON-LD inside a `ShoppingCenter`; the footer carries the mall's JSON-LD with its channels as `sameAs`. Channel links (Instagram, Telegram channel, Google Business, Yandex Maps) come from `MALL_*_URL` and are read at request time (`connection()`), so one Docker image works with any settings; only https links on each channel's own hosts are shown. Incoming traffic from those profiles is attributed by `utm_source` (Stage 7 A).
Rejected: Next's `robots.ts`/`sitemap.ts` metadata files (one answer for all hosts, built ahead of time); channel links in the database with an admin form (four links that change once a year; revisit if the customer wants to edit them without a deploy); putting `SITE_ORIGIN` into static metadata (`metadataBase` would be frozen at build time).
Revisit when: the customer gives the mall's address and hours (#80): add them to the ShoppingCenter JSON-LD; or the site gets more than ~10 000 URLs (split the sitemap).

## 2026-12-20 — Audit log page: superadmin only, keyset pages, the chain check behind a superadmin-only database function
Why: The log holds every change in the mall, including invitation e-mails and before/after snapshots, so it is not part of any role section: only the superadmin opens it (as with staff and roles, decisions 2026-12-15). Pages go by id ("older than #N", 50 a page) instead of OFFSET, so a page stays correct while new rows arrive and the query stays fast on a large log. The hash-chain check (`audit_log_verify()`, S25) reads every row as the owner, so the app role still cannot call it; the page calls `audit_log_check()`, which itself refuses anyone but an active superadmin (two checks: the app and the database). A test changes a row with the triggers off inside a rolled-back transaction and the check names that row.
Rejected: giving the log to a role section (an analyst would see staff e-mails); OFFSET pagination (rows shift as the log grows); granting `audit_log_verify()` to the app role (any staff page bug could run a full-table scan).
Revisit when: the log passes ~1M rows (the check becomes slow: verify from a stored checkpoint) or the customer wants store owners to see their own store's history (RLS already allows it: add a cabinet page).

## 2026-12-20 — Analytics: hourly counters with no personal data, a client beacon, a closed list of sources
Why: F12 asks for visits, searches, store cards and contact clicks per day/week/month. Counters per Tashkent hour (`site_stats`, like `screen_stats`) answer that without storing anyone: no IP, no user agent, no cookie, no user id; search terms that look like a phone number or an e-mail (5+ digits, "@") are dropped. Events come from the browser (`/api/e`, `navigator.sendBeacon`) because pages are cached and prefetched, so counting on the server would count robots and prefetches, not people. Abuse limits: same-origin only, 1 KB body, 60 events per address per minute and 6000 overall, robots and headless browsers ignored, hourly ceilings per bucket (2000; page views 20000), at most 3000 distinct search terms a day (then "other terms"). Sources are a fixed list (direct, qr, kiosk, bot, search, instagram, telegram, facebook, maps, other): a made-up `utm_source` cannot add rows. The bot's searches, store cards and promotions list are counted in the internal API with source "bot". A new role section "analytics" (view only); ASSUMPTION: the built-in analyst gets it, the content manager does not.
Rejected: Google Analytics / Yandex Metrica (visitor data leaves to a third party, a cookie banner, blocked by ad blockers; the mall can still add one later); one row per event (≈ millions of rows a year and personal data by accident); server-side counting in page renders (counts prefetches and caches badly).
Revisit when: the customer wants unique visitors or funnels (needs a consent decision first, #87), or the table passes ~1M rows (add monthly roll-ups and a retention period).

## 2026-12-20 — Stage 6 independent review: tenant commands only in private chats, the linked Telegram id shown in the cabinet, a global bot limit
Why: a fresh-agent review of `stage-5...stage-6` found no critical or high issues; one medium and five low, all handled: (M) the proxy rule that blocks `/api/internal` was only in the uncommitted DEPLOY.md — now committed with the release (the Bearer token stays the real guard). (L) a forwarded link could link a stranger's Telegram: the cabinet now shows the linked Telegram id and says to unlink if it is not you. (L) `/mystore`, `/link`, `/unlink` and link payloads work only in a private chat. (L) two codes claimed at once by one Telegram user raised a unique-index error: `telegram_link_claim` now upserts. (L) the POST body is read with a byte cap, not read whole. (L) a global limit of 1200 bot requests a minute on top of 40 per user. (Nit) a slug too long for the 64-byte callback data gets a site link instead.
Rejected: a "Link to store X?" confirmation step in the bot (the cabinet id display covers it with less code; revisit if tenants report confusion); refusing http for WEB_INTERNAL_URL (it is an internal Docker address by design; DEPLOY.md says so).
Revisit when: the bot gets write actions (#86): then add the confirmation step and an audit row per bot action.

## 2026-12-20 — Telegram bot: Node + grammY service without database access; one internal API with a service token; tenants link with a one-time cabinet link and are read-only in R1
Why: Stage 6 (F7, F8, F19, F29; S8, S20, S24). (1) Node + grammY, as the developer accepted in #34 (one language with the web app, shared TypeScript habits); STAGES still said Python, fixed. (2) The bot has no `DATABASE_URL`: it calls `/api/internal/bot/*` with `BOT_SERVICE_TOKEN` (32+ chars, compared in constant time); the proxy does not route `/api/internal` from the internet. Every call names the Telegram user, which gives a per-user limit (40/min) and the tenant check. (3) The webhook secret header is checked by grammY's `webhookCallback({ secretToken })`; a wrong or missing header is 401 (test). (4) Tenant link: a 24-character random code (18 bytes, base64url) in a `t.me/<bot>?start=link-…` link from the cabinet, 15 minutes, one use, only its SHA-256 stored; claiming goes through `telegram_link_claim()` (SECURITY DEFINER, not PUBLIC). No rights are stored with the link: `me` reads the account, membership and `store_permissions` each time, so a switched-off or removed tenant is refused on the next request (DB test). (5) `/start qr-<code>` only reads the sticker's spot: the `/q/` redirect already counted the scan. (6) Tenants only read in the bot for now (#86 ASSUMPTION); edits stay in the cabinet so there is one place for rights and audit. (7) The chat language lives in the bot's memory (50 000 chats); after a restart it falls back to Telegram's language.
Rejected: Python + aiogram (the original proposal; a second language and toolchain for one small service); the bot reading Postgres directly (a leaked bot container would hold DB credentials; S24); a short numeric link code typed into the bot (guessable; the review had just flagged unsalted 8-digit hashes); storing languages in the database (another table and endpoint for a preference that Telegram already suggests).
Revisit when: the customer answers #86 (tenant edits in the bot), wants a Mini App (#80), or the bot runs in more than one replica (then the language store and rate limits move to Postgres/Redis).

## 2026-12-20 — Kiosk shell: Ubuntu 24.04 LTS Server + cage + Chromium kiosk, started by systemd (supersedes the Tauri 2 kiosk part of #59, answers #61)
Why: the developer set the kiosk requirements on 2026-12-20: not an ordinary browser, OS and app start by themselves, no way out to a terminal (Ctrl+Alt+T and system settings blocked), automatic restart and watchdog, last map and catalog offline, one Device ID per kiosk, remote update and monitoring, block from the admin panel, data isolated per device; Ubuntu 24.04 LTS, Chromium full-screen kiosk, Next.js PWA, systemd, restricted user and hardened OS; no printer, payment terminal or other peripherals. (1) No desktop environment is installed at all (Server image), so Ctrl+Alt+T, the settings app and a file manager do not exist rather than being "blocked". (2) cage is a one-window Wayland compositor: no panel, no Alt+Tab, no VT switching without `-s`; `NAutoVTs=0`, masked Ctrl+Alt+Del and debug shell, SysRq off. (3) Chromium `--kiosk` plus a managed policy: only the ekran. origin opens, devtools, downloads, printing, extensions, incognito and guest mode are off; the page itself blocks long-press menus, selection, drag and zoom. (4) Recovery: `Restart=always`, a one-minute watchdog timer (service down, browser process gone, RAM low), the hardware watchdog (30 s) and a nightly restart inside the sleep hours. (5) Device ID, block, isolation, offline and monitoring already exist in the app (pairing token, "Uzish"/switch off, RLS by app.screen_id, the Service Worker, last seen + statistics); switching a screen off now also revokes its tokens. (6) Without peripherals Tauri 2 brings nothing the browser lacks for the kiosk; it stays the candidate for the staff desktop app (Stage 14).
Rejected: Ubuntu Desktop + GNOME kiosk tweaks (a whole desktop to lock down, Ctrl+Alt+T and settings exist and must be blocked one by one); Porteus Kiosk (ready-made, but configured through its own service, remote management is a paid subscription, and our setup would not be in the repo); Tauri 2 shell for the kiosk (Rust build and per-OS installers for no gain without peripherals); Windows 11 Assigned Access (the earlier #61 assumption; licence per kiosk).
Revisit when: the customer picks hardware that Ubuntu 24.04 does not support well (touch panel drivers), or peripherals (printer, card reader) are added; then a native shell (Tauri) is back on the table.

## 2026-12-20 — Stage 5 independent review: device statistics bounded by the playlist and per-hour ceilings; switching a screen off revokes its tokens
Why: an independent review of `main...stage-5` (fresh agent, given the code, not our conclusions) found no critical or high issues, two medium and five low. Fixed: (M1) the kiosk and sticker QR links checked the per-kiosk budget before the per-address one, so one address could use up a kiosk's budget; now the address goes first. (M2) a paired device could write any count (up to 10 000 per bucket, 500 buckets a POST) for any ad: `screen_stat_add` now keeps an ad only if it is in the screen's own playlist or its background, accepts kiosk touches and routes only from a kiosk, and every hourly bucket stops at what a screen can physically do (1200 shows at one ad per 3 s; 600 for the rest), in the database and in the device queue. (L3) a flood of new rate-limit keys could push out a full bucket such as `pair:all`: full buckets are now kept while they block. (L4) one `clientIp()` for every limit (first value, trimmed, 64 chars). (L5) a switched-off screen's old tokens came back when it was switched on: switching off now revokes them. (L6) `screen_stat_add` and `kiosk_qr_scan` were executable by PUBLIC: now only `db_app`. (L7) up to two ad uploads are read at once per process (each may hold 100 MB).
Rejected: signing the kiosk QR link with an HMAC (the QR is printed on a public screen, so a copied link replays anyway; the per-hour ceiling bounds the damage); expiring idle device tokens (a kiosk in a closed wing would have to be paired again; revisit with the customer).
Revisit when: the reverse proxy is set up (it must overwrite X-Real-IP, DEPLOY.md); the customer wants QR scans used for money (then they need a stronger proof than a redirect).

## 2026-12-20 — Screen statistics are hourly counters written only through SQL functions; screens sleep at night and follow the Tashkent day/night theme
Why: F34/F36 ask how often each ad is shown and how many routes it brings; F37 and #78 ask for a day/night look and dark screens at night. (1) A screen shows ~6 ads a minute, ~9 000 events a day; storing one row per event would be ~270 000 rows a day for 30 screens. Counters per Tashkent hour (screen, kind, ad, store) answer every report question at a fraction of the size. (2) The device keeps its counts in localStorage per hour and sends them once a minute, so nothing is lost offline; the database accepts up to 7 days late, drops the future. (3) The app role cannot write the table: a device calls `screen_stat_add()` (SECURITY DEFINER), which takes the screen from the device's own context, so one screen cannot count for another; the phone side of a kiosk QR goes through `/k/<screen>/<store>`, which calls `kiosk_qr_scan()` (active kiosk, published store only) with the same dedupe as sticker scans (cookie, 10 min, preview robots ignored, caps). (4) "Routes per ad" = a kiosk route whose store is the store of the ad that was on screen when the visitor touched the kiosk. (5) Screens are black in `SCREEN_SLEEP_HOURS` (default 23:00–08:00, ASSUMPTION #85) and switch the theme at 18:00/06:00 Tashkent, ignoring the device's own dark mode and zone. The map stays a light "paper" map at night (a `data-theme="day"` island); this also fixed unreadable light text in the site's map panel in the night theme.
Rejected: one row per event (size, and the report would need aggregation anyway); a public INSERT policy on the table (anyone with a device token could write any screen's numbers); counting kiosk QR scans in the site map page with a beacon (needs JavaScript and is easy to fake; the redirect is how sticker scans already work).
Revisit when: the customer gives the mall hours (#85) or wants the sleep hours editable in the admin (then a settings table); Stage 7 analytics (F12) needs the same data next to site events.

## 2026-12-20 — Kiosk flow runs inside the screen page: own keyboard, the public map in kiosk mode, QR to the public site
Why: F35 asks for ads on top, "Qayerga borasiz?", store search, "you are here", the route with time, and a QR to continue on the phone; idle returns to the ads (#78: 60 s, customer). (1) A screen of kind "kiosk" gets a touch layer over the same ad player: the playlist keeps running underneath, so returning to the ads costs nothing. (2) The search uses an on-screen keyboard (Latin and Cyrillic layouts): a locked kiosk has no physical keyboard and the OS keyboard may not show in kiosk mode; the existing search key makes "шарқ" and "sharq" find the same store. (3) The route reuses the public map (`PublicMap`) with a `kiosk` prop: the start is fixed to the kiosk's zone, nothing links away from the kiosk (no store page, no site search), and the QR opens `/map?store=&from=` on the public site origin (SITE_ORIGIN), not on ekran.; a bot QR is added when the bot username is set. (4) The map data comes in the page HTML, and store logos/photos go into a capped Service Worker cache (600 files), so search and route work with the server down (checked on a production build).
Rejected: a separate kiosk app or page tree (second copy of the map and route code); the OS on-screen keyboard (behaviour differs per OS, #61 not answered); opening the store page on the kiosk (a visitor could wander off into the site and leave it there).
Revisit when: the kiosk shell is chosen (B3, #59/#61): a native shell may give a better keyboard; the customer wants the kiosk to show store products or promotions (today only the store card and route).

## 2026-12-20 — Playlist templates: the day schedule lives on each slot and the device checks it on the Tashkent clock
Why: F49 asks for templates with order, seconds, background, promotion time and a day schedule. (1) Each slot of a playlist may have its own seconds (pictures), a time window (HH:MM–HH:MM) and week days; a window like 22:00–02:00 runs past midnight and belongs to the day it starts. One playlist then holds the whole day ("morning slots", "evening slots") and the screen group stays one concept. (2) The device evaluates the windows itself, at every swap, on a fixed UTC+5 clock (Uzbekistan has had no daylight saving since 1992), so the schedule holds offline and does not depend on the device's time-zone setting — only on its UTC clock. (3) A playlist has a background colour and an optional background ad (picture or looping video, cropped to fill); a switched-off or ended background is left out. (4) "Nusxa olish" copies a template (slots and background, no screens) for another screen group. (5) Each new ad is added hidden, shown and the old one removed in one step; every swap is measured with `performance.measure("screen-swap")`. Production build, Chromium, 8 swaps: median 0.4 ms, max 7.4 ms; a video became visible only with readyState 4 (a frame ready), so no black frame.
Rejected: a schedule of whole playlists per screen (playlist A 08–12, B otherwise) — a second layer to explain, and the same effect is one template with windowed slots; device local time via `Intl` time zones — a kiosk set to the wrong zone would play the evening ads in the morning; server-side filtering only — the screen would stop following the schedule when offline.
Revisit when: the customer answers #63 (playlist rules); a screen needs different playlists by day of the year (holidays) — then add date-range slots or a calendar layer; the swap is re-measured on the real kiosk hardware (Stage 5 B3).

## 2026-12-20 — Screen ads: one file per orientation, playlist = screen group, Service Worker plays offline
Why: F34/F36 ask for ads on every screen that keep running when the internet drops. (1) An ad is one file for one orientation; a picture's orientation comes from its pixels, a video's from the admin. A screen plays only the ads of its own shape (no letterboxing); the playlist page warns how many slots a screen will skip. (2) A playlist is an ordered list of ads and the screens that point to it are the group; one screen plays one playlist. (3) Pictures are re-encoded to WebP (long side 1920 px, no metadata); videos are stored as uploaded after checking the container bytes (MP4 with a known brand or WebM); no server transcoding. (4) The device player downloads each file through a Service Worker (cache first for /media/a, network first for the page and the playlist) and shows the next ad on top of the current one, so there is no empty frame. Checked on a production build: with the server stopped the screen kept looping, and a reload with the server stopped opened the page from the cache and went on playing.
Limits chosen in the app are wider than the ASSUMPTIONS in #44 (≤ 50 MB, ≤ 30 s) and #63 (5–60 s): upload ≤ 100 MB, a picture 3–120 s, a video plays to its end (cut at 5 min). The assumptions stay the recommendation for marketing; the wider limits avoid refusing a slightly longer file before the customer answers.
Rejected: one ad with two files (9:16 and 16:9) — the customer has not said every ad comes in both shapes (#44); server video transcoding (ffmpeg on the server: CPU, a new dependency, a queue) — revisit if marketing uploads phone videos the screens cannot play; screen groups as a separate table — a playlist already groups screens, a second concept would be one more thing to explain.
Revisit when: the customer answers #44 and #63; a screen needs two playlists by time of day (Stage 5 B2 schedule).

## 2026-12-20 — Screens sign in as devices: one-time pairing code, then a hashed, revocable device token
Why: a kiosk or TV is not a person and has no one to type a password or a 2FA code (F34, ARCHITECTURE 1.1). The admin presses "Juftlash" and gets an 8-digit code that lives 15 minutes and works once (a new code cancels the old one); the device types it on `ekran.[domen]` and receives a random 32-byte token in an httpOnly, Secure `__Host-screen` cookie (400 days). The database keeps only the SHA-256 hash of the code and of the token, so a database leak does not let anyone pose as a screen. "Uzish" revokes every token of that screen at once and the next request (60 s heartbeat) shows the pairing page again. Rights live in Postgres: the device context sets `app.screen_id`, RLS lets a device read only its own `screens` row and a trigger lets it change only `last_seen_at`. Pairing is rate-limited (10 per address, 200 overall per 10 minutes): 8 digits = 10^8 codes, so guessing an open code inside its 15 minutes is out of reach.
A new role section "screens" (view / edit; pairing and revoking = superadmin) instead of a fixed `marketing` role (#43 ASSUMPTION): the boss can build a "Marketing" role in the roles builder. All existing roles got "screens: none".
Rejected: a staff user account per device (passwords on a public screen, 2FA impossible); a signed long-lived JWT (cannot be revoked without a deny list, which is the same table); trusting the device by IP (mall LAN shares addresses, see the QR review).
Revisit when: the kiosk shell (Stage 5 B3, #59/#61) can store a key in the OS (TPM / keychain): then the token can move out of the cookie.

## 2026-12-20 — Independent review of Stage 4: what was fixed and what stays by design
Why: AGENTS.md asks for a fresh review before shipping auth and public endpoints. A separate agent read the stage-4 diff (roles, invitations, promotions, promo codes, QR, proxy) and found no high-severity issue, 2 medium and 7 low. Fixed: (1) QR scans are deduplicated by a 10-minute cookie, not the IP (the mall Wi-Fi shares one IP), link-preview robots do not count, and caps per sticker and per address limit pumping; the in-memory limiter now has a hard key limit; (2) X-Forwarded-Host counts only when it names one of our origins, plus a deploy check that a spoofed value is ignored; (3) the promo-code "redeeming" setting is trusted only inside the owner-run trigger; (4) a promotion the mall hid stays hidden until the mall approves it again (`hidden_by_mall`); (6) a promo code links only to its owner's promotion (trigger); (7) an invite link is checked before the slow password hash; (8) the invite page sends no Referer; (9) a new role section "promotions" (campaigns and promo codes); existing roles got their catalog level, so nothing changed for anyone today.
Rejected: (5) re-review when only the products of a live promotion change; kept as decided in #83 (the site shows only reviewed products anyway). Trusting X-Forwarded-Host only behind an env flag: Next's own redirect render needs it, so the guarantee stays with the reverse proxy (docs/DEPLOY.md).
Revisit when: the customer answers #83; or several app servers run (move the limiter to Postgres/Redis).

## 2026-12-16 — QR stickers print a short /q/<code> link that counts the scan, then redirects
Why: one printed link must keep working when the map, the zone or the target (site / bot / choice) changes, and every sticker needs its own counter (F19). A redirect route records the scan once (rate limit: 1 per visitor and sticker per 10 min) and sends the visitor to `/<locale>/map?from=<zone>&src=qr-<code>` or to the bot. The language comes from the phone (Accept-Language), not from the sticker. Scans store no IP or user id. The bot (Stage 6) must not count `/start qr-…` again: every count happens at /q/.
Rejected: printing `/uz/map?from=<zone>` (dead after the zone moves, no counter, fixed language); counting on the map page render (prefetch and reloads inflate it); Google Analytics UTM (needs consent, hard to tie to a sticker; #34 chose our own events).
Revisit when: several app servers run (move the in-memory scan limiter to Postgres/Redis), or the generic `events` table (F12) is built — then scans can move there.

## 2026-12-16 — Promo codes: the database holds the use limit; codes are unique in the mall and not public
Why: two cashiers can type the same code at the same second; the redemption trigger locks the code row, checks it and bumps `uses`, and a CHECK keeps `uses <= max_uses` (test: 10 parallel redemptions, limit 3 → exactly 3). A mall-wide unique code means a cashier never has to ask "which store's QISH20?" (ASSUMPTION #84). Codes are not readable by the public; only an active code linked to a visible promotion shows on its page.
Rejected: checking the limit in TypeScript before the insert (race: both requests see 2 of 3); per-store code namespaces (same text, two discounts); a public "check code" endpoint before online sales exist (lets anyone enumerate codes).
Revisit when: online checkout arrives (R2) and codes must be applied to an order, or the customer answers #84.

## 2026-12-16 — Promotions: whole Tashkent days, hidden by RLS after the end, store review via the product switch
Why: F6 says "muddat o'tsa avtomatik nofaol". Instead of a worker that flips a status, the read policy shows a promotion only while `now()` is inside its dates, so an ended one can never leak even if a job fails; the store and the mall still see it (archive, #74). Days are whole Tashkent days (UTC+5, no DST): a shop owner thinks "until the 31st", not in hours. A store under review (F9) sends new or changed text/dates/banner to the mall; only changing the product list keeps it live (#83 ASSUMPTION). Mall campaigns have no store and need no review (#73 answer). Banners reuse the product photo pipeline (WebP copies, 1600 px minimum).
Rejected: a pg-boss job that sets `hidden` at the end (one more moving part; a stopped worker would leave old promotions on the site); time of day in the form (more fields, rarely needed).
Revisit when: the customer wants promotions that start at a given hour, or a separate approval rule for promotions.

## 2026-12-16 — The proxy reads X-Forwarded-Host before Host
Why: Next renders a server action's redirect target with an internal request (Host = the Node server); with Host only, every action redirect on admin./kabinet. whose path also exists on the site (stores, promotions) rendered the public page. Proved by logging both headers in the proxy.
Rejected: absolute redirect URLs (Next still renders them in-process, tried); client-side navigation after every action (each form would need its own effect).
Revisit when: Next forwards the original Host on internal renders, or the app sits behind a proxy that cannot set X-Forwarded-Host.

## 2026-12-16 — Developer answers: R1 to 0.7.0 then merge to main and go on to R2; deploy only on paper; photos at least 1600 px
Why: the developer answered P1–P4 and #19, #20, #34, #58, #59, #64 on 2026-12-16. One branch and PR per stage, tags pushed, a report after each push. When R1 (0.7.0) is done I merge it into main myself (the developer allowed it) and continue with R2. No server deploy until the developer deploys; `docs/DEPLOY.md` is kept up to date instead. #58 "only good camera photos": the minimum long side goes from 600 to 1600 px, the old "low quality" line. Bot in Node (grammY), as the accepted #34 assumption said.
Rejected: keeping 600 px with a warning (the developer wants only good photos); a Python bot (a second language and runtime for one small service).
Revisit when: the customer complains that tenants cannot upload phone photos, or a real server is ready for deploy.

## 2026-12-16 — Developer override: build the remaining stages without a stop per stage, commit and push each stage
Why: the developer asked (2026-12-16) to answer all open questions once and then have every stage built in a row, with a commit and push per stage, instead of confirming each stage first (AGENTS.md section 5, Phase 4).
Rejected: confirming each stage before starting (the default rule; slower, the developer chose speed).
Kept: tests must pass before a commit; an independent review before auth/payment code ships; PRs are merged by the developer; no deploy without a separate request; stakeholder questions without an answer keep their ASSUMPTION.
Revisit when: the developer asks to go back to stage-by-stage confirmation, or a stage needs an outside key (bot token, payment or fiscal account) that only the customer can give.

## 2026-12-15 — Invitations: hashed one-time token, no RLS on the table, account made by a button
Why: the token is 32 random bytes; only its SHA-256 is stored, so a leaked row or backup cannot be used as a link, and the superadmin sees the link once. The invited person has no session, so the table follows the Better Auth tables (no RLS, only `src/server/invitations.ts` touches it). Opening the link only shows a page; the button creates the account under a row lock (a link works once, even with two clicks). The person then signs in and must turn on 2FA, as all admin staff do. Accept is limited to 10 tries per IP and 5 per link in 10 minutes.
Rejected: storing the token itself (anyone who reads the database could join the staff); creating the account on GET (link previews in chat apps open links and would use them up); a temporary password from `staff:create` (it travels in chat and nobody is forced to change it).
Revisit when: an email/SMS provider is chosen, or store owners get invitations too (F44).

## 2026-12-15 — Staff page manages only "staff" accounts; access is switched off, not deleted
Why: superadmins hold every power, so creating, demoting or disabling one stays a deliberate command-line step (`npm run staff:create`) until the mall says otherwise; nobody can change or disable their own account (no lock-out by mistake). Disabling sets `users.disabled_at`: sign-in answers like a wrong password, sessions end at once (trigger), and the audit log keeps pointing at a real account. ASSUMPTION (developer to confirm).
Rejected: deleting the user (loses who did what in the audit trail and the 2FA history); letting the superadmin demote another superadmin from the page (one click away from losing the last superadmin).
Revisit when: the mall has more than one superadmin who must manage each other, or asks for a "last superadmin" safeguard instead.

## 2026-12-15 — Roles builder: staff kind in the enum, permissions in a roles table; some powers stay superadmin-only
Why: RLS only needs "mall staff or not" (`app.is_mall_staff`), so the database enum becomes a kind (`superadmin`, `staff`, `tenant`) and what a staff member may do lives in `roles.sections` (section → none/view/edit), read on every request (no cookie cache), so an edited role applies at once. The old `content_manager` and `analyst` become two built-in roles with the same rights as before. ASSUMPTION (developer to confirm): map publish, delete, the store permission matrix and staff/roles management stay superadmin-only, as decided for #66 ("putting anything live is the superadmin's call").
Rejected: one enum value per role (needs a migration for every new role, which is what F48 forbids); free-form permission strings (typos grant nothing silently and cannot be listed in the UI).
Revisit when: the mall wants to hand publishing or staff management to a non-superadmin role, or store-side roles (F44, Stage 12) need actions that do not fit view/edit.

## 2026-12-15 — 3E and Stage 4 ship together as 0.4.0; invitations are copy-a-link; mall side first
Why: the developer chose all three (2026-12-15). One release keeps the planned version numbers (Stage 5 = 0.5.0). No email or SMS provider is chosen yet (#37), so the superadmin copies a one-time link (72 hours) and sends it by any channel; opening the link only shows a page, a button sets the password (AGENTS.md: a link must not act just by being opened). Store-side roles (F44) use the same tables but get their UI with the till in Stage 12.
Rejected: two releases (shifts every later stage number); email invitations (needs provider research and secrets first); store-side roles now (about one more day, most permissions would have nothing to control yet).
Revisit when: an email/SMS provider is chosen, or the mall asks for store staff accounts before Stage 12.

## 2026-12-15 — Stage 3 "pilot floor created in the editor" is accepted with the seeded demo map
Why: the developer decided (override of the STAGES.md wording). The published map v1 has 3 floors with 18 store zones each, all linked; the drawing came from `scripts/seed-demo-map.mts` as a draft, the superadmin checked and published it in the admin editor. The map document, geometry and pre-publish checks have unit tests (`web/src/lib/map/map.test.ts`); the editor's drawing UI itself has no automated test, only manual checks and screenshots (stage3a-*).
Rejected: drawing floor 1 again by hand before the release (about 20–30 minutes; proves the "no developer needed" goal end to end, the only gap it closes is a manual walk through the drawing UI, which was already done while building Stage 3A).
Revisit when: the mall's real floor plans arrive — then the mall's staff draw the real floors in the editor, and that is the real acceptance test.

## 2026-12-15 — Store interior photos: own table with a per-photo review status, gated by "edit info"
Why: F51 with the ASSUMPTION from #82 (up to 6 photos, uploaded from the cabinet, mall review). Photos belong to the store card, so the "canEditInfo" switch (and content mode not "mall") decides, not "canEditCatalog". Each photo is reviewed on its own (pending / published / rejected + reason), so one bad photo does not take the others off the site. The store_photos_guard trigger repeats the rules (no self-approval, no review note by the store, file facts immutable, max 6), and uploads of one store are serialized with a transaction advisory lock: a tenant may not lock the stores row (its RLS UPDATE policy is staff only).
Rejected: reusing product_images with a nullable product_id (mixes two RLS rules in one table); reviewing the whole set at once like product photos (one rejected photo would hide all); counting the limit only in the app (parallel uploads could pass it).
Revisit when: the customer answers #82 (count, who uploads, review) or stores need more than 6 photos.

## 2026-12-15 — Pull two small pieces into Stage 3: map-to-phone QR and a Telegram bot button
Why: developer request (2026-12-15). The phone side already works (/map?store=…&from=<zone> opens the route), so a QR on the store panel is small; the QR opens the website map (no app or bot needed). The bot button is only a t.me deep link with the bot name from .env, hidden while there is no bot.
Rejected: building the Telegram bot now (Stage 6; bot name and token come from the mall, #80); the full kiosk app now (Stage 5; kiosk technology #59 and OS #61 are open); a "site or bot" choice page before the route (one extra step).
Revisit when: Stage 5 builds the kiosk shell and Stage 6 the bot; then the QR may offer "continue in Telegram".

## 2026-12-15 — The app version shown by /health comes only from the repo-root VERSION file
Why: /health read web/package.json, which the 0.2.0 release did not bump, so it reported 0.1.0 after the release. next.config.ts now reads VERSION once (dev start / build) and inlines it as APP_VERSION; a missing or non-X.Y.Z VERSION fails the build. web/package.json "version" is no longer used by the app.
Rejected: bumping web/package.json in every release (two files to keep in sync; already forgotten once); reading VERSION from disk at request time (the deployed container may not have the repo root).
Revisit when: the deploy builds web/ without the repo root in the build context (then pass APP_VERSION as a build arg).

## 2026-12-15 — Routes: Dijkstra over hand-drawn corridors with costs in seconds; lifts link every floor, escalators and stairs the next floor
Why: the customer draws corridors by hand (#68), so the graph is small (≈100 nodes per floor) and a plain O(n²) Dijkstra answers in well under 1 ms in the browser — no server call, works on a kiosk offline. Seconds, not metres, let a lift's wait compete fairly with walking: lift 30 s wait + 6 s per floor, escalator 20 s and stairs 28 s per floor (ASSUMPTION, tune after the pilot). On the demo map the south entrance → C-302 route is "north 32 m → central escalator to floor 3 → west 65 m", the customer's own example. Shops are never walked through; a connector near the middle of a floor is called "central".
Rejected: A* (no gain on a graph this small); routes on the server (a public endpoint to rate-limit, and kiosks need offline); automatic corridors from free space (the customer chose hand-drawn, #68).
Revisit when: escalator direction matters (one-way pairs), or a floor plan grows past a few thousand nodes.

## 2026-12-15 — The map is one JSON document per version; floors and zones tables are a derived index
Why: the editor saves the whole floor set at once (undo, autosave, publish a version, roll back), which is one row update instead of hundreds of row diffs. zod validates the document on every save (limits on floors, zones, points). `floors`/`zones` are rewritten from the document on save and publish so SQL and RLS can still answer "which floor is store X on". Saves carry a revision number and lock the row (optimistic lock), so two editors cannot overwrite each other silently. At most one draft and one published version (partial unique indexes); the public reads only the published one, and links to stores the public cannot see are stripped before the document leaves the server.
Rejected: normalised tables only (every drag = many writes; versions and rollback need copies anyway); a separate map service or GeoJSON tile server (overkill for 3–5 floors).
Revisit when: two people need to edit the same floor at the same time (then per-floor documents or CRDT).

## 2026-12-15 — Stage 3 scope grows to the customer's map requirements: free drawing, stairs, store panel, category by floor, multi-floor routes (~5 days instead of 3)
Why: the customer (2026-12-15) sent a reference picture and answers #66–#80: floors are drawn from scratch in the editor (no plan files, no fixed floor count); zones are moved, resized, reshaped and rotated; lifts, stairs, escalators and WC go anywhere; icons and emblems are placed; clicking a store shows its interior photos and products (F51); a category shows which floors have it (F50); routes go between floors by lift, stairs or escalator with side words (east/west). Only the superadmin publishes (#66).
Rejected: a photo-realistic 3D map as in the reference picture — it is a render, not something a browser draws from data; we draw a 2D top view in the same warm style (shadows, logos, glowing route) and keep "3D view" as a later Could. Real brand logos in demo data — demo uses made-up names; tenants upload their own logos.
Revisit when: the pilot shows that the 2D view is hard to read, or the customer asks for 3D explicitly.

## 2026-12-14 — Roles builder (F48) moves from Stage 2C to Stage 3, together with staff invitations (supersedes the F48 placement in the Stage 2C plan)
Why: a role is only useful when it can be given to someone, and Stage 2 has no staff management UI (staff accounts are still created with `npm run staff:create`). Building the builder first would ship a screen nobody can use. Stage 2C keeps the per-store permission matrix (F29), which tenants feel at once.
Rejected: a builder without invitations (unusable); squeezing invitations into Stage 2 (adds ~1 day to a 3-day stage).
Revisit when: the customer needs a custom staff role before Stage 3.

## 2026-12-14 — Store search runs in memory over published stores with one search key (Latin, Cyrillic, Russian); no search index yet
Why: a mall has at most a few hundred stores (ASSUMPTION; the exact count is still open, #4), so filtering them in JS after one indexed query is well under 1 ms and keeps one function (`searchKey`) for text and query. Cyrillic is mapped to Uzbek Latin, apostrophes dropped, "ye" → "e", so «Шарқ», "Sharq" and "ШАРК" give the same result (unit-tested and DB-tested). Category names in all languages are part of the key.
Rejected: PostgreSQL full-text search (no Uzbek dictionary; still needs the Cyrillic mapping); pg_trgm index (useful later for typos); an external engine (Meilisearch) — another service to run for 300 rows.
Revisit when: product search across all stores is needed (thousands of rows), or typo tolerance is asked for (then pg_trgm on the stored key).

## 2026-12-14 — Mall review (F9): new and changed products of a reviewed store wait as `pending`; price, sale price, stock and order stay live; the database enforces it
Why: the customer wants the mall to see what goes on its site (F9), but a store must be able to change a price at once (#65). Name, description, category, MXIK and photos go back to review when a live product changes; draft and hidden apply at once. Triggers refuse a non-staff publish or content change on a live product, so a bug in the app cannot skip review. Review is per store (`store_permissions.requires_review`, default on), so trusted stores can skip it. Approval re-checks the publish rule (name, price, photo).
Rejected: review only in the app (one missed check publishes); a copy of the product for the pending version (doubles the schema; the live version would stay visible meanwhile — kept as an option if the customer wants that, see #65).
Revisit when: the customer answers #65, or the queue grows beyond what one content manager reviews a day.

## 2026-12-14 — Permission matrix saves carry a version; a save from an older form is refused as stale
Why: two superadmins editing the same store would otherwise silently overwrite each other (lost update). The form sends the version it was opened with; the server locks the row (`FOR UPDATE`), compares, saves, bumps the version (S21) and writes the audit row with before/after.
Rejected: last write wins (silent loss of a security setting); a lock held while the form is open (stale locks).
Revisit when: more admin forms need the same pattern (then a shared helper).

## 2026-12-14 — Store logos: square WebP copies (128/256/512) with the whole logo fitted on a transparent background; no original kept
Why: logos are shown small (64–88 px, up to 3× density) and must not be cropped (wide wordmarks). Keeping no original avoids storing EXIF data and saves space; the store can upload again. Same upload route pattern as product photos (Origin, 2FA session, rate limit, capped read, 5 MB, 200 px minimum).
Rejected: a server action (1 MB body limit, auth after body read); cropping to a square (cuts wordmarks); SVG logos (script risk unless sanitised).
Revisit when: kiosks need bigger logos, or SVG is asked for.

## 2026-12-14 — Every DB transaction first awaits `io()` (Next 16 Cache Components)
Why: Prisma names each interactive transaction with `crypto.randomUUID()`. The public pages read no cookies, so Next's prerender validation reached that call and reported "unstable value crypto.randomUUID() while prerendering". `await io()` in `withDbContext` marks database work as request-time; it resolves at once during a request and in tests.
Rejected: `"use cache"` for public reads (would need cache invalidation on every publish; added later if load needs it); `connection()` per page (easy to forget on a new page).
Revisit when: public pages get cached on purpose (then a cached read path without a transaction).

## 2026-12-14 — Performance budget: ≤ 20 ms for local touch feedback, ≤ 1 s for server actions; measured, not assumed
Why: the developer asked for "no more than 20 ms, never over 1 s". One frame at 60 Hz is 16.7 ms, so local feedback (drag, swipe, open the viewer) must be done in the same frame; anything that goes to the server shows its result at once and confirms later. Measured on a 1366×768 touch device (dev build): tap → photo 22 ms, swipe → next photo 16–17 ms, sharp 1600 px copy 94 ms. Big originals (30–50 MB) are never decoded on screen: decoding a 50 MP JPEG takes hundreds of ms on any device; a screen-sized WebP copy is opened instead.
Rejected: showing the original file in the viewer (slow decode, high RAM); no budget at all (regressions go unnoticed).
Revisit when: production-build measurements or kiosk hardware (#61) show the budget is missed.

## 2026-12-14 — Proposal: desktop and kiosk apps as a Tauri 2 shell around the same web app, with a local cache and a sync queue (pending #59, #60)
Why: Tauri uses the OS webview, so the installer is a few MB and RAM use is lower than Electron (one benchmark: 8.6 MiB vs 244 MiB on disk, ~172 vs ~409 MB RAM; see RESEARCH 6). A native shell gives a guaranteed local disk cache (browser storage can be evicted unless persistent), full-screen lock for kiosks and access to printers and scanners for the POS. The UI stays one codebase. The Telegram bot gets the same "load once" effect by storing each photo's file_id after the first upload and resending by file_id.
Rejected: Electron (bigger installer and RAM, same benefit); PWA only (simplest, but storage is best-effort and kiosk lock depends on the browser; kept as the web fallback); a separate native app (two UIs to maintain).
Revisit when: the developer picks the technology (#59) or the kiosk OS is not Windows/Linux (#61).

## 2026-12-14 — Load protection lives in front of the app (reverse proxy + CDN); the app adds per-user limits and a bounded image queue
Why: a load test of one Node process (production build, 100 parallel clients) gave ~365 req/s for /media and ~254 req/s for a page, all 200, p95 under 0.5 s. That is fine for normal traffic but no single process survives a real DDoS; that has to be absorbed before it reaches Node: nginx limit_req/limit_conn, /media served as static files with a 30-day cache, and a CDN/DDoS service in front. Inside the app: upload rate limit per user (120 per 10 min), at most 2 images processed at once and 8 waiting (the rest get "busy"), body read with a hard cap after auth.
Rejected: rate limiting by IP inside Node only (spoofable behind a proxy, still burns CPU); no queue cap (a burst of 4K uploads could exhaust memory).
Revisit when: traffic numbers from production, or when the rate limit must be shared across several app instances (then Redis).

## 2026-12-14 — Photo upload moves from a server action to an authenticated route handler; server actions back to the 1 MB default (supersedes the "one server action per photo" part of the photo storage decision)
Why: an independent review found that raising the server-action body limit to 32 MB applied to every action, before any auth check, so anyone could send 32 MB bodies. The route checks Origin, session and store first, then the per-user rate limit, then reads the body with a hard cap (413 above it). Also added: security headers (nosniff, frame DENY, CSP frame-ancestors, Referrer-Policy, Permissions-Policy), a DB trigger that forbids moving a product to another store, row locks for photo checks, and a 50 MP / 1:4 shape limit for images.
Rejected: keeping the action with a larger limit (limit is global); a separate upload service (more to run for one endpoint).
Revisit when: uploads go directly to object storage with signed URLs (if media moves off the app server).

## 2026-12-14 — Design v3 is applied through a `.work` wrapper (admin and cabinet only); the public site keeps v2
Why: the developer approved Lapis & Saffron for work screens; the public site was not part of the request. A scoped class remaps the old token names (coral, sky, mint, sun) to v3 colours, so the Stage 2A admin forms switched without rewriting every component.
Rejected: changing the global tokens (would repaint the public site unasked); a second Tailwind theme (two builds, more to maintain).
Revisit when: the public site is redesigned (Stage 2D) — then one token set.

## 2026-12-14 — Product photos: private original on disk + WebP copies served by a Next route; one server action per photo
Why: originals can carry GPS/camera EXIF, so they never leave the server; visitors get 480–3840 px WebP made by sharp (metadata stripped, EXIF rotation applied). Format and size are read from the bytes, not the file name. A 4K photo is up to 30 MB, so each photo is its own request (body limit 32 MB) with a progress bar. Files are written before the DB row and removed if the transaction fails; on delete, files go after the commit. Copies of draft products are reachable only by their random UUID (not listed anywhere).
Rejected: storing images in Postgres (DB grows by GBs, backups slow); a paid image CDN (monthly cost, data abroad — RESEARCH); uploading all photos in one request (one 30 MB failure loses all).
Revisit when: storage passes ~50 GB or we add a second server — then S3-compatible object storage and the reverse proxy serves `/media` directly.

## 2026-12-14 — Manual product order is a `position` column with steps of 10, saved after every drag
Why: F39 needs the site to show products in the owner's order. Steps of 10 leave room; a reorder rewrites only rows whose position changed, ignores ids of other stores, and is audited as one `product.reorder` row. Drag is disabled while a search filter is on, so a partial list cannot reshuffle hidden products. Keyboard/touch users get ← → buttons on each card.
Rejected: a drag-and-drop library (dnd-kit; +1 dependency, the native HTML5 API plus buttons covers mouse, keyboard and touch); fractional ranks (harder to explain, not needed at hundreds of products per store).
Revisit when: a store has thousands of products — then paginate and reorder within a page or category.

## 2026-12-14 — Stage 2B = big images + drag sorting in design v3; stock, POS, KPI and store roles become R2 Stage 12
Why: developer decision (#52). Images and ordering are catalog work that the public pages (2D) need now; stock, POS, KPI and roles depend on fiscal receipts (Stage 10) and feed the sales log, so they go right before it. The old Stage 12 (sales log, 1.0.0) is now Stage 13; R2 grows by ~4 days. Supersedes the stage list in the 2026-12-14 kiosk entry.
Rejected: building POS in R1 (R1 would slip by a week and POS would ship without receipts).
Revisit when: the customer needs in-store sales before R2.

## 2026-12-14 — Serial numbers: per unit or per batch, chosen per product (#53); customer identified by bot, phone or gift card (#54)
Why: developer decisions. Clothes with tags (jeans "1132AB") need per-unit tracing for returns; cheap items are received as a batch. Three ways to identify a customer at the till so a lost receipt never blocks a return.
Rejected: forcing per-unit serials on every product (slows the till for socks and accessories).
Revisit when: the gift card design is answered (#55).

## 2026-12-14 — Stock is an append-only movement ledger; sale and stock deduction in one transaction
Why: the developer requires that a sale always leaves the stock and every step is traceable (receipt date, batch/serial, sale time, seller). Quantity on hand is the sum of movements (receipt, sale, return, write-off, count adjustment), never edited in place; a sale writes the receipt, its movements and KPI in one DB transaction with a CHECK that stock cannot go below zero and an idempotency key so a double click cannot sell twice. Cost price lives only in owner-visible columns (RLS + role check).
Rejected: a mutable `quantity` column (no history, lost updates when two cashiers sell at once); deducting stock in a background job (a crash between sale and deduction leaves stock wrong).
Revisit when: offline sales are needed (a kiosk/POS without internet) — then sales queue locally and sync with the same idempotency keys.

## 2026-12-14 — KPI from the amount actually paid; store discounts never reduce fixed salary
Why: developer decision (#48): each seller has a personal rate on the post-discount paid amount; returns subtract KPI; a plan threshold can add a fixed bonus. Fixed salary is independent of store promotions.
Rejected: KPI on list price (would pay commission on money the store never received).
Revisit when: stores ask for profit-based commission (needs cost price per batch, already stored).

## 2026-12-14 — Product images: keep the original, serve generated WebP/AVIF sizes (proposal, F38)
Why: 4K photos are 8–30 MB; sending them to a phone would take seconds and waste data, but zoom and 4K ad screens need full detail. Keeping the original and generating widths 480/960/1600/2560/3840 (sharp, already a Next.js dependency) gives each screen the smallest sharp file, and the original can be re-processed later.
Rejected: storing only one resized copy (loses quality for 4K screens forever); serving originals (slow, expensive bandwidth).
Revisit when: the customer answers OPEN_QUESTIONS #51 or storage grows past the VPS volume, then move originals to object storage.

## 2026-12-14 — Design v3 "Lapis & Saffron" for admin and cabinet (approved by developer)
Why: the developer found v2 not professional enough for all-day work. v3 follows the pattern of large commerce back offices (dark frame, off-white work area, one bright action colour) with our own colours: chrome #131C2B, canvas #F4F5F7, ink #1B2433, saffron #F5A524 for the one main action, lapis #1F5FBF for links and selection; every pair checked at WCAG AA or better. Inter font for tabular numbers. Concept: docs/design/concept-v3-work.html.
Rejected: v2 glass style for work screens (decorative, lower density); copying Amazon orange #FF9900 (would look like a clone).
Revisit when: real store staff test the cabinet and report problems.

## 2026-12-14 — Admin catalog: role matrix in code, only superadmin deletes (ASSUMPTION)
Why: Stage 2A needed some rule today; deleting a store removes its products, map link and promotions, so it is the riskiest action. `canCatalog(role, action)` in `web/src/lib/permissions.ts` is the single place to change; every write is checked on the server and written to the audit log.
Rejected: letting content_manager delete (one mistake erases a store); waiting for the Stage 2C permission matrix (would block CRUD).
Revisit when: the customer answers OPEN_QUESTIONS #46 or Stage 2C adds the per-store permission matrix.

## 2026-12-14 — Store card: publish requires names in 3 languages, store unit and a category (ASSUMPTION)
Why: a published card without a unit cannot be found on the map, and without a category it cannot be browsed; everything else only raises the completeness percentage, so drafts can be saved with just the Latin name.
Rejected: requiring every field (stores would stay drafts for weeks waiting for a logo); no rule (empty cards on the public site).
Revisit when: the customer answers OPEN_QUESTIONS #45.

## 2026-12-14 — Store unit is a plain text column on stores; zod is a direct dependency
Why: the map (Stage 3) is not built yet, but admins need to record "A-112" now; a nullable `unit` column is one small migration and becomes the link key for map rooms later. zod was already installed through Better Auth, but importing a transitive package breaks when that package upgrades, so it is pinned directly (^4.6.7).
Rejected: a `units` table now (no map data to fill it); hand-written validation (more code, no type inference).
Revisit when: Stage 3 adds map rooms; then unit may become a foreign key.

## 2026-12-14 — Secret checks fail closed and run at two layers: Claude Code hook and git pre-commit
Why: The /baho review found that the project hooks never ran today: Claude Code was opened in d:\dev, so mall-portal/.claude/settings.json was not loaded, and the edit check only covered Edit/Write while many files were written through Bash. security_check.py also allowed the edit when its input was bad or it crashed. Now the PreToolUse wrapper covers Edit, Write, MultiEdit, NotebookEdit, Bash and PowerShell and blocks (exit 2) when Python is missing or the check crashes; a git pre-commit hook (core.hooksPath scripts/git-hooks) blocks staged secrets, real .env files and private key files for every tool and person. The prompt logger is the opposite: it must never block a prompt, so it always exits 0 and writes failures to the gitignored .claude/hook-errors.log. 28 tests with synthetic secrets run locally and in CI.
Rejected: only fixing the folder Claude Code is opened in (Bash writes and human commits would still be unchecked); a secret-scanning dependency such as gitleaks (one more tool to install; our patterns cover the keys this project uses).
Revisit when: The project adds a provider whose keys our patterns do not know, or before the repo goes public: then add gitleaks in CI.

## 2026-12-14 — Design tokens as CSS variables; Manrope instead of Plus Jakarta Sans
Why: Stage 2.0. All colours live in globals.css variables mapped to Tailwind (`bg-canvas`, `text-ink`, `bg-primary`...); the night theme only swaps the variables, so components carry no `dark:` pairs. Plus Jakarta Sans (concept v2) has no basic Cyrillic subset in Google Fonts, so Russian and Uzbek Cyrillic would fall back; Manrope has latin, latin-ext and cyrillic and looks close. Primary buttons are ink-black by day and champagne by night.
Rejected: Tailwind `dark:` classes everywhere (two colours per element, easy to miss); Plus Jakarta Sans (no Cyrillic); Onest/Golos (good Cyrillic, but less like the approved concept).
Revisit when: The customer has a brand book with its own font or colours.

## 2026-12-14 — Screens and kiosk are in R1 as a new Stage 5; later stages shift by one
Why: The developer approved #42. The kiosk → phone route is the main new customer flow and needs the map and route (Stage 3) and promos (Stage 4), so it goes right after them. A new stage keeps every stage at 1–3 days; R1 grows from ~14 to ~17 days. Bot is now Stage 6, launch Stage 7 (0.7.0 = R1), R2 is Stage 8–12.
Rejected: folding the kiosk into Stage 4 (a 5-day stage, too big to review and roll back); moving it to R2 (the customer flow would wait for payments).
Revisit when: The customer answers #41 (hardware) or #43 (who places ads) in a way that changes the scope.

## 2026-12-14 — Night theme switches on automatically in the evening and with the device dark mode
Why: The developer approved: the light day concept v2 is the base, the dark v1 stays for the evening. The page picks night from 18:00 to 06:00 local time or when the device asks for dark mode; a manual choice in the header wins and is kept in localStorage. A tiny inline script sets the theme before the first paint, so there is no white flash.
Rejected: dark only (too heavy by day); light only (a bright screen in an evening mall); time only, ignoring the device setting.
Revisit when: Analytics or customer feedback show people switch the theme by hand often.

## 2026-12-14 — Phones use the web (PWA) and the Telegram bot, not a React Native app
Why: The developer approved #39. A kiosk QR must open the route at once; an app would first need a store install. TZ 6 asks for Next.js and SEO, and one codebase serves the site, kiosk, screens and Mini App.
Rejected: React Native / Expo now (a second codebase, install friction in the main flow).
Revisit when: R3 needs loyalty cards or push notifications that the web cannot give; then Expo on the same API.

## 2026-12-14 — Daytime design (concept v2) is the base: light background, black text, bright accents
Why: The developer reviewed concept v1 "Noir & Champagne" (dark) and found it too heavy and oppressive for daytime visitors; the day concept v2 was approved for the README. Light glass works over soft colour blobs; one sans font (Plus Jakarta Sans) replaced the thin serif. Primary buttons are black with white text because white text on coral fails WCAG AA at 14px.
Rejected: dark-only v1 (good at night, too heavy by day).
Revisit when: The night mode proposal (v1 colours switched on in the evening and by the device dark-mode setting) is decided in OPEN_QUESTIONS #40.

## 2026-12-14 — CI on GitHub Actions with a real PostgreSQL service; production audit blocks only on critical
Why: Stage 1 D. The DB tests (RLS, audit, auth) are the most important ones and need a real PostgreSQL, so CI starts postgres:16 as a service, creates db_migrator/db_app with the same init script as local Docker and random passwords per run, applies migrations as db_migrator and runs tests as db_app. Type check runs after build because Next generates route types during build. `npm audit --omit=dev` still reports 3 high findings, all in the Prisma CLI's `effect` dependency (a dev tool pulled in as a peer of @prisma/client); the fix would downgrade Prisma to 6.x, so the audit step blocks on critical only. First run green in 1m13s.
Rejected: SQLite or mocks in CI (RLS and triggers would not be tested); blocking on high (CI red because of a dev-only tool with no safe fix).
Revisit when: Prisma ships a version without the vulnerable `effect` (then switch to --audit-level=high), or Node 20 support ends for our stack (move CI and local to Node 22/24).

## 2026-12-14 — GET /health checks the database and returns 503 when it is down
Why: A deploy must be able to tell "app started" from "app works". The body has only status, version and db state, no error text, so it cannot leak connection details. It runs at request time (connection()), never as a build-time snapshot.
Rejected: A static 200 (passes even when the database is down); returning the error message (leaks host and port).
Revisit when: Health needs more checks (queue worker, disk space) in Phase 5.

## 2026-12-14 — Auth hardening after independent review: endpoint allowlist, per-area keys, real-IP header, sessions end on role change
Why: An independent review (fresh agent, given the code only) found: (1) rate limits could be bypassed with a fake X-Forwarded-For, or collapse into one shared bucket behind an appending proxy; (2) the 2FA requirement was enforced only by pages, and Better Auth's other endpoints (two-factor/disable, change-password, revoke-sessions) were reachable; (3) one shared secret let a cabinet cookie be valid for admin endpoints, and a role change did not end sessions; (4) a correct password on the wrong host returned a different error than a wrong password; (6) "trust this device" could skip TOTP for 30 days. Fixes: only 6 endpoints are exposed (others 404); getStaffSession denies by default; signing/encryption key derived per area (HMAC of BETTER_AUTH_SECRET); client IP only from X-Real-IP (AUTH_IP_HEADER), which our reverse proxy must set; a DB trigger deletes a user's sessions when role or authz_version changes; wrong-area sign-in answers exactly like a wrong password; trustDevice is rejected. 28 DB tests cover each fix. This supersedes the earlier "Rate limit storage ... keyed by client IP from the reverse proxy header" entry for the header choice.
Rejected: Trusting X-Forwarded-For with trustedProxies (we do not know the proxy chain yet); deleting sessions in application code on role change (a forgotten code path would keep old sessions).
Revisit when: We add a screen that needs another Better Auth endpoint (add it to ALLOWED_PATHS with a test), or the reverse proxy is configured (Phase 5).
Still open: the bootstrap password printed by staff:create is not forced to change (fixed by invitations in Stage 3).

## 2026-12-14 — Staff auth: one Better Auth instance per entry point; session row stores its area; no cookie cache; TOTP 2FA required for mall staff only
Why: Stage 1 C. Separate instances give admin and cabinet separate cookies (__Host-admin_session, __Host-cabinet_session, other auth cookies __Host-admin.*) and separate CSRF origins. A database hook refuses to create a session when the user's role does not fit the area, and stores the area on the session; getStaffSession() checks area and the CURRENT role on every request, so a role change or deleted session takes effect on the next request (tests: revocation, role change). Cookie cache is off for the same reason (one extra DB read per page is fine at our size). 2FA is forced for admin staff (F14); for tenants it is offered but optional, as F14 says "recommended". Origin/CSRF checks are forced on because Better Auth turns them off under NODE_ENV=test. 25 DB tests + 17 unit tests.
Rejected: One shared instance with a role check only in pages (one cookie would work on both hosts); cookieCache (a revoked session would live until the cache expires); forcing 2FA on tenants now (not asked; F14 says recommended).
Revisit when: Customer accounts arrive (R2: a third instance for the site), or a second app server is added (move rate-limit storage from memory to the database or Redis).

## 2026-12-14 — Rate limit storage is in memory and keyed by client IP from the reverse proxy header
Why: One app server (#35), so in-memory counters are correct and cost nothing. Better Auth needs the real client IP; without a forwarded-for header all clients share one bucket (seen in dev: our own screenshot run hit 429). In production the reverse proxy must overwrite X-Forwarded-For with the real client address so a client cannot spoof it.
Rejected: Database storage (extra table and writes for one server); no limit in dev (we want to see it working).
Revisit when: More than one app instance, or the reverse proxy is chosen in Stage 1 D / Phase 5 (configure trusted IP header there).

## 2026-12-14 — Dev server listens on localhost only (was 0.0.0.0)
Why: The developer noticed the port was open. next dev listened on all interfaces, so anyone on the same Wi-Fi could open the dev app. "-H 127.0.0.1" broke Next's dev rewrite proxy (it calls http://localhost:3000, which resolved to ::1), so we use "-H localhost", still loopback only. Postgres was already bound to 127.0.0.1:5433.
Rejected: Firewall rule only (depends on each machine's settings); 127.0.0.1 (breaks rewrites in dev).
Revisit when: Someone needs to test on a phone in the same network (then bind to the LAN on purpose, for that session only).

## 2026-12-14 — RLS context is set per transaction with set_config(..., true); auth tables (users) have no RLS; audit chain runs as SECURITY DEFINER
Why: Stage 1 B. Transaction-local settings disappear at commit or rollback, so a pooled connection never carries one user's context into another request. Login has to find a user by email before any context exists, so users (and Better Auth's session tables in Stage 1 C) are protected by the auth layer instead of RLS. The audit hash trigger must read the last row even when the caller's RLS context hides other stores' rows, so it runs as the owner with a fixed search_path; an advisory lock plus taking the id after the lock keeps id order equal to chain order. UUID defaults moved into the database (gen_random_uuid()) so raw SQL and tests get ids too. Verified by 12 integration tests (npm run test:db).
Rejected: Session-level SET (leaks context across pooled connections); RLS on users with a special "login" context (more complex, no extra safety for a table the app must read during login); prisma-side uuid() defaults (raw SQL inserts fail).
Revisit when: A connection pooler in transaction mode is added (check that set_config stays inside the transaction), or customer accounts (R2) need RLS on their own tables.

## 2026-12-14 — Routing: our own proxy.ts (Next.js 16) handles host and locale; next-intl is used for messages only; URL segment "cy" maps to lang="uz-Cyrl"
Why: Next.js 16.5 renamed middleware to proxy.ts and allows one proxy file. It must do two jobs: pick the area by Host (F32) and the locale by path, so a single small function (src/lib/routing.ts, 9 unit tests) is simpler than chaining next-intl's middleware with rewrites. The area folder is always inserted (/uz/x -> /uz/{area}/x), so one host can never open another area. "cy" in the URL is kept as decided (#34), but as a language tag it means Welsh, so html lang and hreflang use uz-Latn, uz-Cyrl and ru.
Rejected: next-intl createMiddleware plus our rewrites (two layers rewriting the same path); "uz-cyrl" in the URL (longer, the developer already chose /cy).
Revisit when: We need localized pathnames (e.g. /ru/magaziny), which next-intl's routing handles better.

## 2026-12-14 — Session cookies use the __Host- prefix per app: __Host-site_session (SameSite=Lax), __Host-admin_session and __Host-cabinet_session (SameSite=Strict)
Why: Developer's rule on 2026-12-14: each app keeps its cookie only on its own host. The __Host- prefix makes the browser reject the cookie unless it is Secure, Path=/ and has no Domain, so it can never be sent to another subdomain. Lax on the public site keeps customers signed in when they arrive from Telegram or Instagram links; Strict on admin and cabinet blocks cross-site requests from carrying the session. Details in docs/ARCHITECTURE.md 5.0.1.
Rejected: A shared cookie with Domain=.[domain] (every subdomain receives it, isolation breaks); Lax everywhere (weaker CSRF protection for staff panels).
Revisit when: Single sign-on across the three apps is required.

## 2026-12-14 — Promotions and ads are open to everyone (site visitors, registered customers, mall subscribers); no per-store consent gate (supersedes the consent part of "Each store has its own customer base" below)
Why: Developer's correction on 2026-12-14: anyone who visits the website, registers or subscribes to the mall sees and receives promotional messages; there is no barrier. Stores still see only their own customer base. Customers get notifications by default and can unsubscribe; per-store marketing_consent is removed from store_customers.
Rejected: Per-store marketing consent (added by the AI as an assumption; the developer does not want it).
Revisit when: The customer's lawyers require explicit consent for a channel such as SMS (OPEN_QUESTIONS #38).

## 2026-12-14 — Three entry points on separate subdomains (site, admin, cabinet) served by one Next.js app with host-based routing; self-signup only for customers on the site, staff accounts by superadmin invite
Why: Developer's decision on 2026-12-14: the website, the superadmin panel and the store owners' cabinet are separate, and only customers register through the website. One app and one deploy keep the 2-week R1 realistic; middleware routes by Host, each host has its own host-only session cookie, and customers and staff live in separate tables with separate login flows, so a customer session can never open admin or cabinet. admin.[domain] can get an IP allowlist in Caddy. Tenants with payment permission must use 2FA because key changes require 2FA re-confirmation (F31).
Rejected: Three separate Next.js apps (three builds and deploys, shared code duplicated); one host with /admin and /cabinet paths (shared cookies, no separate access rules per host); open signup for staff.
Revisit when: Admin or cabinet needs a different release cycle or team; then split into separate apps.

## 2026-12-14 — Each store has its own customer base derived from orders and follows, visible only to that store; marketing only with per-store consent
Why: Developer's requirement on 2026-12-14: every store tracks its own customers. store_customers links a customer to a store on the first order or follow and keeps counts and totals; RLS limits it to the store; export needs the can_export_customers permission and is audited. Consent is per store so one store's opt-in does not let another store send messages.
Rejected: Every store sees all mall customers (privacy and competition problem); a separate CRM product (out of scope, TZ puts CRM in stage 3).
Revisit when: The customer's lawyers set other rules for sharing customer data with tenants (OPEN_QUESTIONS #38).

## 2026-12-14 — Authorization is layered: server-side check on every operation, no permission cache in R1, PostgreSQL RLS as a second layer, no database credentials in the bot, tamper-protected audit log
Why: Developer's mandatory security requirements on 2026-12-14. The main risk is bypassing RBAC and tenant isolation (permission bypass, stale authorization, cross-store data leaks, broken audit). Every request re-reads role, store membership and store permissions; a revoked permission fails the next request and removing a role revokes sessions. store_id comes from the session, never from the client. The app connects as a non-owner role without BYPASSRLS and sets app.user_id / app.store_ids per transaction, so RLS policies stop another store's rows even if a query is wrong. audit_log accepts INSERT only, a trigger rejects UPDATE/DELETE and each row stores the previous row's hash. Details in docs/ARCHITECTURE.md 5.0 and checklist S19–S27.
Rejected: Application checks only (one missed filter leaks data); caching permissions in R1 (stale authorization; reads are cheap at pilot size); bot with its own database access.
Revisit when: Load makes per-request permission reads slow; then add a cache with version-based invalidation (S21).

## 2026-12-14 — Stack confirmed by the developer: PostgreSQL + Prisma, Better Auth, pg-boss, next-intl, own events table, bot through the internal API (supersedes the "proposed architecture baseline" entry below)
Why: Developer confirmed OPEN_QUESTIONS #34 on 2026-12-14. Condition: Better Auth must pass separate tests for 2FA, session revocation, recovery codes and server-side authorization integration (checklist S26) in Stage 1. Still proposals: Tailwind UI, aiogram, media on a volume, monitoring.
Rejected: The alternatives listed in the proposal entry below.
Revisit when: Better Auth fails the Stage 1 tests; then switch to Auth.js with hand-written TOTP.

## 2026-12-14 — Hosting: a dedicated server for the mall portal only (supersedes "Hosting: the existing Hostinger VPS infrastructure used for Clary")
Why: Developer's instruction on 2026-12-14 ("forget Clary, now there is only the mall portal"; chose "separate server"). A shared VPS is a shared point of failure and resource exhaustion risk. One Docker Compose stack with edge/data networks, named volumes, a firewall (80, 443, SSH) and per-container resource limits (checklist S27).
Rejected: Sharing a VPS with another project (one failure or resource spike affects both).
Revisit when: The customer requires hosting under its own account (TZ 6), or load needs more than one server.

## 2026-12-14 — Proposed architecture baseline: PostgreSQL + Prisma, Better Auth (TOTP 2FA), pg-boss worker, next-intl with /uz /cy /ru, own events table, media on a VPS volume (pending developer confirmation, OPEN_QUESTIONS #34)
Why: Fits the decided Next.js full-stack on one VPS without extra services. PostgreSQL is named in the TZ and gives JSONB (zone polygons, 3-language text) and pg_trgm for Latin/Cyrillic/Russian search. Prisma is the easiest schema and migration tool for a junior; partial unique indexes go into SQL migrations. Better Auth ships a TOTP two-factor plugin, so mandatory admin 2FA is not hand-written. pg-boss runs scheduled and retried jobs on PostgreSQL, so no Redis. Own events table gives exact per-QR and per-channel counts and keeps visitor data with the customer. Media on a volume behind a storage interface is enough for a 10–15 store pilot. Details in docs/ARCHITECTURE.md 2.
Rejected: MySQL (weaker JSON and trigram search); Drizzle (closer to SQL, less guidance for a junior); Auth.js (2FA must be built by hand); Redis + BullMQ (one more service to run and back up); Google Analytics only (QR attribution and data location); S3 storage from day one (extra service for a pilot).
Revisit when: The developer chooses differently in #34, media grows past a few GB, or several web instances need shared rate limiting and sessions.

## 2026-12-14 — The Python bot talks to the website through an internal Next.js API with a service token, not to the database directly
Why: Permissions (F29), moderation (F9) and analytics events must follow one set of rules; with direct database access the Python bot would duplicate them and drift. The internal API exposes only the reads and writes the bot needs. Settles the open "bot via API or database" question from 2026-12-13.
Rejected: Bot reads and writes PostgreSQL directly (two copies of business rules, wider database credentials).
Revisit when: The internal API becomes a latency bottleneck for the bot.

## 2026-12-14 — Store payment keys have versions, revocation and an append-only rotation history (envelope encryption, one active version per store and provider)
Why: Developer's requirement on 2026-12-14: every store needs its own key versions, a revocation mechanism and a rotation history. Each transaction records the key version that created it, so a rotated key can still verify webhooks of in-flight payments during a grace window (ASSUMPTION 72 h, OPEN_QUESTIONS #33) while new payments use only the active version. Revocation is immediate and blocks that store's payments until a new key is active. History rows are append-only and never contain the secret. Changing a key needs 2FA re-confirmation. Details in docs/ARCHITECTURE.md 5.1; checklist items S9–S12.
Rejected: Overwriting the key in place (no history, in-flight webhooks fail after rotation, no proof of who changed it); keys in environment variables per store (does not scale to many stores, needs a deploy per change).
Revisit when: The hosting offers a managed KMS, or a provider supports several active keys at once.

## 2026-12-14 — Each store connects its own payment merchant account and its own virtual cash register; the platform routes payments and never holds money (supersedes "one licensed payment aggregator" below)
Why: Developer's answer on 2026-12-14 (customer side, lawyers decide): "each store connects to online payment with its own keys, and its cash register too". With per-store merchant accounts no split payout is needed: Payme Business documents no split API, and only ATMOS advertises splitting (docs/RESEARCH.md 2.1). Store credentials are stored encrypted per store; each payment is created and its webhook verified with that store's keys. Fiscal receipts are issued automatically through the store's own virtual cash register (MXIK code per product, RESEARCH 2.2). R2 starts with Payme and Click (Uzcard and Humo cards work through them) behind a provider adapter; other methods follow per store. Payments stay behind a superadmin flag.
Rejected: One aggregator with split payouts (the mall would hold sellers' money, more legal load, and the main local providers do not document split); storing card data (PCI scope).
Revisit when: The customer's lawyers require the mall to be the merchant of record, or a store has no merchant account of its own.

## 2026-12-14 — Releases: R1 (2 weeks) = catalog, map, QR, bot, website; R2 (+3–4 weeks) = payments, orders, returns, sales journal; each stage split into A/B/C/D steps
Why: Developer confirmed the split proposed in OPEN_QUESTIONS #28 on 2026-12-14. The commerce module does not fit 2 weeks; R1 gives a usable portal first. docs/STAGES.md lists the stages with versions 0.1.0–0.6.0 (R1) and 0.7.0–1.0.0 (R2).
Rejected: Everything in one 2-week release (not realistic with payments, fiscal receipts and returns).
Revisit when: R1 slips by more than 3 days, or the customer needs payments before the portal.

## 2026-12-14 — Fulfilment: pickup from the store first; delivery is built but off, and the superadmin sets per store which methods are allowed and the process steps
Why: Developer's answer on 2026-12-14 (#27): pickup first, online delivery later; "if it can be built, build it", with on/off in the superadmin's hands, per store. Modelled as fulfilment methods (pickup, delivery) with per-store permission and an ordered list of status steps the superadmin defines.
Rejected: Delivery in R2 as a live feature (logistics and pricing not decided); hard-coded order statuses (superadmin must define the process).
Revisit when: The mall signs a courier partner or wants delivery pricing rules.

## 2026-12-14 — Per-store permission matrix set by the superadmin: content, catalog, promos, payments, fulfilment, analytics
Why: Developer's answer on 2026-12-14 (#30): content can be managed by the store owner and by the mall; the superadmin decides per store what the store may edit and see, "even its analytics". Stores put their own products on promotion. One permissions record per store (flags per section) checked on the server for every tenant action.
Rejected: Fixed roles only (superadmin, content manager, tenant, analyst) without per-store overrides; one responsible person per store as the only owner.
Revisit when: The number of flags grows past what one screen can show; then group them into presets.

## 2026-12-14 — Ratings only from verified buyers; returns follow a central minimum policy that each store can extend
Why: Developer's answers on 2026-12-14 (#26, #29). A rating or review is allowed only for a completed order of that store; the mall's minimum return policy applies to all stores and a store may add longer terms or extra conditions.
Rejected: Open reviews from anyone (fake reviews); per-store policies without a common minimum.
Revisit when: The lawyers' review changes the return rules.

## 2026-12-14 — Scope extended with a commerce module: tenant catalog, online payments, orders, returns, store ratings, sales journal (supersedes "Scope: customer TZ MVP" for these items)
Why: Developer's answers on 2026-12-14. Each tenant is the seller (merchant), the mall is the controller and sees sales analytics of every store. Tenants manage their own catalog with photos, per-item discounts and promos; returns need a reason (did not like, wrong size, defect, other) and a description; store ratings are public. TZ section 9 had these in stages 2–3.
Rejected: Keeping payments in stage 3 (developer wants them to work once lawyers approve); the mall as single seller (developer: stores sell, mall controls).
Revisit when: The legal review (OPEN_QUESTIONS #24) forbids a part of the flow, or no aggregator supports per-store payouts (#25).

## 2026-12-14 — Online payments go through one licensed payment aggregator, behind a feature flag until legal approval
Why: Small merchants cannot connect to Uzcard/Humo directly; only banks acquire, so a licensed aggregator or bank gateway is the realistic path (sources in the session log, checked 2026-12-14). One API covers Uzcard, Humo (priority), Visa, Mastercard, Apple Pay, Google Pay, Click, Payme and UzQR (mandatory for merchants since 2026-07-01). Card data never touches our servers; we store only transaction IDs and status, verify webhook signatures and compute amounts on the server. The flag stays off until lawyers sign off (#24).
Rejected: Separate integrations per method (many contracts, many failure points); storing card data (PCI scope, legal risk).
Revisit when: The chosen aggregator lacks split payouts to each store (#25) or a method the developer requires.

## 2026-12-14 — Floors and map zones are data (database + admin map editor), not hand-made SVG files
Why: Developer's strict requirement on 2026-12-14: the pilot starts with floor 1 (10–15 stores), then 5–10 floors may follow, and staff must add floors, stores and zones themselves at any time. Floors, zones (polygons with store_id), entrances, lifts and QR points are rows; the public map renders them. Supersedes the "own static SVG from the floor plan" part of the Lean Hybrid map approach; the floor plan becomes an uploaded background layer in the editor.
Rejected: A static SVG per floor edited by a developer (every change needs a deploy); a paid indoor-mapping SaaS (cost and vendor lock-in for a pilot).
Revisit when: The mall needs true indoor positioning or 3D models beyond what a 2D/2.5D editor gives.

## 2026-12-13 — Delivery target: production-ready product in 2 weeks; remaining phases compressed (developer override)
Why: Developer's instruction on 2026-12-13 ("vaqtimiz kam, 2 hafta ichida tayyor produkt"). Overrides the TZ estimate of 8–13 weeks and the AGENTS.md pacing; Phase 2 and Phase 3 are finished in about one day so Build can start.
Rejected: Full TZ timeline (8–13 weeks); 1–2 week prototype only (developer wants a working product).
Revisit when: The end of week 1 shows the Must list will not fit; then cut Should items first (route, CSV import), never security (2FA, RBAC, tenant isolation).

## 2026-12-13 — Telegram bot in Python (separate service), talks to the same data as the website
Why: Developer's choice on 2026-12-13. The website stays Next.js; the bot is a separate Python process. Library and whether it calls the Next.js API or the database directly are still open (see OPEN_QUESTIONS).
Rejected: A TypeScript bot inside the Next.js project (developer prefers Python for the bot).
Revisit when: Keeping two runtimes in sync costs more than it saves.

## 2026-12-13 — Admin 2FA is mandatory in the MVP (supersedes the "Should / ASSUMPTION" in PRD v0.2 F14)
Why: Developer's decision on 2026-12-13; TZ section 7 requires 2FA for administrators.
Rejected: 2FA as Should or demo-only.
Revisit when: Never for production; only the method (TOTP vs other) can change.

## 2026-12-13 — Hosting: the existing Hostinger VPS infrastructure used for Clary
Why: Developer's decision on 2026-12-13. The team already runs Clary on a Hostinger VPS (Docker, Caddy, Ubuntu), so no new provider, account or learning is needed within the 2-week deadline.
Rejected: Free-tier hosting (no uptime or backup guarantees, see TZ 8: 99.5%); a new provider.
Revisit when: The mall project needs isolation from Clary (separate VPS), or the customer requires hosting under its own account (TZ 6: domain, hosting and repo owned by the customer).

## 2026-12-13 — Backend: Next.js full-stack (route handlers / server actions), no separate API server
Why: Developer's decision on 2026-12-13. One codebase and one deploy for site, admin and tenant cabinet fits a 2-week deadline; TZ 6 already names Next.js.
Rejected: Separate NestJS/Express backend (second codebase); BaaS such as Supabase (less control, data location questions).
Revisit when: The API serves several clients with heavy load, or the Python bot needs features the Next.js API cannot give cleanly.

## 2026-12-13 — Scope: customer TZ MVP plus in-map route as Should (confirms the PRD v0.2 entry below)
Why: Developer chose this on 2026-12-13. The TZ is the customer's written spec; the route was the developer's wish from brainstorm round 2 and nothing depends on it, so it is safe to build last or drop.
Rejected: TZ only (drops the developer's route idea); brainstorm scope with bot marketplace and payment (contradicts the TZ).
Revisit when: The deadline is at risk (drop the route first), or the customer confirms marketplace economics.


## 2026-12-13 — PRD v0.2 follows the customer's TZ v1.0 MVP (pending developer confirmation, OPEN_QUESTIONS #18)
Why: The customer's written TZ (23.11.2026) puts marketplace and payment in stage 3 ("not in MVP without confirmed economics", payment after legal check) and QR routing in stage 2. A written spec outranks our reading of voice messages.
Rejected: Keeping the brainstorm scope (bot marketplace + payment + route in v1) — contradicts the customer's spec and is larger than the 1–2 week deadline.
Revisit when: The developer chooses otherwise in #18, or the customer confirms marketplace economics.


## 2026-12-13 — First version: marketplace inside a Telegram bot (supersedes "Telegram bot for stores, no marketplace")
Why: Developer clarified in brainstorm round 2: buyers purchase products through the bot, stores sell through it, and online payment is for these purchases. Separate web/mobile marketplace apps come later.
Rejected: No marketplace in v1 (previous entry); a web marketplace in v1 (more UI work than a bot).
Revisit when: Bot usage shows buyers want a web catalog with checkout, or the customer rejects Telegram.

## 2026-12-13 — Payment phrase means both online payment and responsive design (supersedes the payment entry below)
Why: Developer added responsive design to their reading; both are now requirements.
Rejected: Only one of the two readings.
Revisit when: The customer confirms the meaning.

## 2026-12-13 — Build order: website core, map, admin, promotions, bot (stores, buyers), payment, route
Why: Steps 1–4 give a complete site to show; the bot needs stores created in admin first; payment needs a merchant contract (test mode for demo); in-mall routing is the hardest and nothing depends on it.
Rejected: Bot first (no stores to sell yet without admin); routing early (high risk for the 1–2 week deadline).
Revisit when: The customer says the bot marketplace matters more than the website.


## 2026-12-13 — Interpret "to'lov moslashgan" as online payment (developer override)
Why: Developer decided the customer means online payment (Uzcard, Humo, Apple Pay, Google Pay, Visa, Mastercard). The AI's reading of the transcript leaned to "to'liq moslashgan" (fully responsive), because the sentence is about phones, tablets and computers. Developer instruction wins; recorded as ASSUMPTION, open question #1 and #12.
Rejected: Responsive-only reading (kept as a requirement anyway, not as the meaning of this phrase).
Revisit when: The customer confirms, or the payment object (#12) cannot be defined without a marketplace.

## 2026-12-13 — First version: Telegram bot for stores, no marketplace
Why: Developer's scope choice in brainstorm round 1; the customer called the marketplace a "future" idea.
Rejected: Full marketplace (cart, orders, delivery) in v1, too big for a 1–2 week deadline.
Revisit when: Customer asks for online orders, or the payment question (#12) needs a cart.

## 2026-12-13 — Languages: Uzbek and Russian at launch
Why: Developer's choice; covers the main audience of a mall in Uzbekistan.
Rejected: Uzbek, Russian and English from day one (more content and translation work).
Revisit when: Customer confirms tourists or foreign tenants are a target.


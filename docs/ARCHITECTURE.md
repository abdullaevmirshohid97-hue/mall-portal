# Arxitektura

> Faza 3. Asos: `docs/PRD.md` v0.7, `docs/RESEARCH.md`, `docs/decisions.md`. Har bir muhim tanlov `decisions.md` da.
> **Holat:** 2026-12-21, R1 va R2 qurildi (1.0.x). Stack asosiy qismi tasdiqlandi (#34); **TAKLIF** belgisi qolganlari hali ochiq.
> Relizlar: R1 = portal (Stage 1–7, ekran va kiosk Stage 5 da), R2 = savdo (Stage 8–14: to'lov 8, ombor 9, buyurtma 10, chek 11, qaytarish 12, kassa 13, hisobotlar 14; tartib 2026-12-21), `docs/STAGES.md`.

## 1. Umumiy ko'rinish

```mermaid
flowchart LR
  subgraph Users[Foydalanuvchilar]
    V[Tashrif buyuruvchi / xaridor<br/>brauzer, telefon]
    T[Ijarachi<br/>kabinet]
    A[Markaz: superadmin,<br/>kontent-menejer, analitik]
    TG[Telegram foydalanuvchi]
    QR[QR stikerlar<br/>kirish, lift, eskalator]
  end

  subgraph VPS[Alohida server · faqat mall portal · Docker Compose]
    C[Caddy<br/>HTTPS, reverse proxy]
    W[web: Next.js<br/>sayt + admin + kabinet + API]
    J[payments: fon vazifalari<br/>host cron, har 5 daqiqa]
    B[bot: Node + grammY]
    DB[(PostgreSQL)]
    M[(media: rasm fayllari<br/>volume)]
  end

  subgraph Ext[Tashqi xizmatlar]
    TGAPI[Telegram Bot API]
    PAY[Payme / Click<br/>har do'konning o'z hisobi · R2]
    FIS[Virtual kassa / OFD<br/>provayder orqali · R2]
  end

  V --> C
  T --> C
  A --> C
  QR -->|?src=qr-…| C
  QR -->|/start qr-…| TG
  C --> W
  W --> DB
  W --> M
  J --> DB
  TG --> TGAPI
  TGAPI -->|webhook| C
  C -->|/tg/webhook| B
  B -->|ichki API, servis tokeni| W
  W -->|to'lov yaratish| PAY
  PAY -->|webhook| C
  J -->|chek, qayta urinish| PAY
  PAY --- FIS
```

**Asosiy g'oya:** bitta Next.js ilova (sayt, admin panel, ijarachi kabineti va API) va bitta PostgreSQL baza —
"bitta haqiqat manbai". Bot alohida Node (grammY) servis, lekin bazaga to'g'ridan-to'g'ri emas, **Next.js ichki API**
orqali ishlaydi: ruxsatlar, moderatsiya va analitika qoidalari bir joyda qoladi. Rejali ishlar (provayder bilan
solishtirish, muddati o'tgan buyurtmalar, Click chek outbox) — host cron har 5 daqiqada ishga tushiradigan
`payments` servisi (`npm run payments:reconcile`, decisions 2026-12-21); doimiy `worker` jarayoni yo'q.

### 1.1 Uchta kirish nuqtasi (PRD F32)

| Host | Kim uchun | Ro'yxatdan o'tish | Kirish |
|---|---|---|---|
| `[domen]` | Mehmonlar va mijozlar | Ha, faqat mijoz (telefon tasdig'i, #37) | Ko'rish ro'yxatsiz; buyurtma — mijoz akkaunti bilan |
| `admin.[domen]` | Superadmin, kontent-menejer, analitik | Yo'q — superadmin taklifi | Parol + majburiy 2FA |
| `kabinet.[domen]` | Do'kon egasi va xodimlari | Yo'q — superadmin taklifi | Parol + 2FA (tavsiya; to'lov ruxsati bo'lsa majburiy) |

Uchalasi bitta Next.js ilova va bitta deploy; ajratish `Host` bo'yicha (decisions 2026-12-14). Bot `[domen]` ning ichki API siga ulanadi.

**Tasdiqlandi (PRD F34, F35; #39, #42 — dasturchi 2026-12-14): to'rtinchi kirish nuqtasi `ekran.[domen]`** — kiosk va katta ekranlar uchun. Odam emas, **qurilma** kiradi: superadmin har ekranni ro'yxatdan o'tkazadi va bir martalik juftlash kodi beradi; qurilma faqat o'z pleylistini o'qiy oladigan, bekor qilinadigan token oladi. Ekran turi: `kiosk` (sensorli, "Siz shu yerdasiz" zonasi bilan) yoki `display` (faqat reklama). Sahifalar shu Next.js ilovada (`app/[locale]/screen`), Chrome kiosk rejimida ochiladi; pleylist va media brauzer keshida saqlanadi (Service Worker), internet uzilsa ham aylanadi; yangilanish — har 60 s so'rov (**ASSUMPTION**). Kiosk QR kodi `[domen]/{til}/yol?from=<kiosk>&to=<do'kon>` yoki bot `/start route-<kiosk>-<do'kon>` ga olib boradi.

**Stage 5 A da qilindi (2026-12-20):** `screens`, `screen_pairings`, `screen_tokens` (3.1 jadvalida), qurilma sahifasi `app/[locale]/screen`, holat API `GET /api/screen/state` (200 yoki 401), admin `admin.[domen]/{til}/screens`.

**Stage 5 B da qilindi (2026-12-20):** `ad_items`, `playlists`, `playlist_items`, `screens.playlist_id`; yuklash `POST /api/admin/ads` (xom bayt, 100 MB gacha), qurilma navbati `GET /api/screen/playlist` (200 yoki 401), fayllar `/media/a/<id>.webp|mp4|webm` (Range bilan). Qurilmada `public/screen-sw.js` Service Worker: `/media/a/*` kesh-birinchi, sahifa va navbat tarmoq-birinchi (uzilganda keshdagisi). Pleyer keyingi reklamani oldindan yuklab, joriysining ustiga qo'yadi (qora kadr yo'q).

**Stage 5 B2 da qilindi (2026-12-20):** pleylist = shablon. `playlist_items` ga `duration_s` (shu joydagi soniya), `from_minute`/`to_minute` (Toshkent vaqti, daqiqa; yarim tundan o'tishi mumkin) va `days` (bitmask, bit 0 = dushanba) qo'shildi; `playlists` ga `background` (#rrggbb) va `background_ad_id`. RLS: qurilma o'z pleylistining fon reklamasini ham o'qiydi. Jadvalni qurilma o'zi tekshiradi (`inWindow`, doimiy UTC+5), shuning uchun internet uzilsa ham jadval ishlaydi. "Nusxa olish" shablonni (ekransiz) ko'chiradi. Almashish `performance.measure("screen-swap")` bilan o'lchanadi.

**Stage 5 C da qilindi (2026-12-20):** "kiosk" turidagi ekranda pleyer ustida `KioskFlow`: reklama → "Qayerga borasiz?" (ekrandagi klaviatura, lotin/kirill, kategoriya) → do'kon → `PublicMap` kiosk rejimida (boshlanish = kiosk zonasi, saytga havola yo'q, QR sayt manziliga `SITE_ORIGIN`, bot QR bot nomi bo'lsa) → 60 s tegilmasa reklamaga qaytadi. Xarita ma'lumoti sahifa HTML ida keladi; `screen-sw.js` do'kon logolari va rasmlarini (`/media/l`, `/media/p`) 600 tagacha keshlaydi. Sof mantiq: `src/lib/kiosk.ts`.

**Stage 5 D da qilindi (2026-12-20):** `screen_stats` (soatlik hisoblagich: kun, soat, ekran, tur `ad_shown|kiosk_open|route|qr_scan`, reklama, do'kon). Ilova jadvalga to'g'ridan-to'g'ri yozolmaydi: qurilma `POST /api/screen/stats` → `screen_stat_add()` (o'z `app.screen_id` si bilan), telefon `/{til}/k/{ekran}/{do'kon}` → `kiosk_qr_scan()` → xaritaga yo'naltiradi. Admin "Statistika" yorlig'i (7/30/90 kun): kunlar, reklamalar, ekranlar, do'konlar. Tungi soatlar `SCREEN_SLEEP_HOURS` (feed.sleep, qurilmada tekshiriladi), mavzu Toshkent soati bo'yicha; xarita "kunduzgi orol" (`data-theme="day"`).

**Stage 5 B3 da qilindi (2026-12-20):** kiosk qobig'i `infra/kiosk` (Ubuntu 24.04 LTS Server): systemd `poytaxt-kiosk.service` → `cage` → Chromium `--kiosk` (faqat ekran origini, boshqaruv siyosati), watchdog timer, kechki qayta ishga tushirish, apparat watchdog, VT/SysRq/USB disk yopiq, `ufw`, avtomatik xavfsizlik yangilanishlari; ixtiyoriy SSH faqat kalit bilan. Ekran sahifasida `DeviceGuard` (menyu, belgilash, sudrash, zoom yo'q) va ulash kodi uchun ekrandagi raqam tugmalari. Reliz oldidan review: `screen_stat_add` faqat o'z pleylistidagi reklamani hisoblaydi, kiosk turlarini faqat kioskdan oladi, soatlik hisob chegarasi `screen_stat_cap()` (1200/600); ekranni o'chirish uning tokenlarini bekor qiladi.

Taklif qilingan jadvallar (R1): `screens` (nom, tur, zona/qavat, holat, oxirgi aloqa), `screen_tokens` (xesh, bekor qilish), `ad_items` (media, do'kon, aksiya, muddat, 9:16 / 16:9 fayl), `playlists` va `playlist_items` (tartib, davomiylik, qaysi ekranlar), `screen_events` (ko'rsatildi, tegildi, yo'l so'raldi, QR skan) — analitika F12, F36 uchun.

**Platforma (#39, tavsiya):** telefon uchun alohida React Native ilova emas — sayt PWA sifatida (bosh ekranga qo'shiladi, tez ochiladi) va Telegram bot/Mini App. Premium ko'rinish CSS bilan: oq kartalar va yumshoq soya (dizayn v8 «Lola», 1.5.0; shaffof glass olib tashlandi), CSS animatsiya va View Transitions, video fon (`<video muted autoplay playsinline>`), `prefers-reduced-motion` hurmat qilinadi.

## 2. Stack

| Qatlam | Texnologiya | Nega | Asosiy muqobil | Qaror |
|---|---|---|---|---|
| Frontend + backend | Next.js (App Router), TypeScript, route handlers / server actions | Bitta kod, bitta deploy; SEO uchun server render | Alohida NestJS API | decisions 2026-12-13 |
| UI | Tailwind CSS + o'z komponentlar, v3 dizayn tokenlari | Maketdagi premium uslubni aniq takrorlash | Tayyor UI kit | **TAKLIF** |
| i18n | `next-intl`, URL da til: `/uz`, `/cy`, `/ru` | 3 interfeys varianti, SEO uchun alohida URL | Cookie bo'yicha til (SEO yomon) | tasdiqlandi (#34) |
| Database | PostgreSQL 16 | TZ taklifi; relyatsion ma'lumot + JSONB (zona poligonlari, tarjimalar) + `pg_trgm` qidiruv | MySQL | tasdiqlandi (#34) |
| ORM / migratsiya | Prisma | Junior uchun o'qilishi oson sxema, migratsiyalar; maxsus indekslar SQL migratsiyada | Drizzle (SQL ga yaqinroq) | tasdiqlandi (#34); RLS siyosatlari SQL migratsiyada |
| Auth | Better Auth: email/parol + TOTP 2FA, sessiya cookie | 2FA plagini tayyor; rollarni o'zimiz boshqaramiz | Auth.js (2FA ni o'zimiz yozamiz) | tasdiqlandi (#34); Stage 1 da 2FA, sessiyani bekor qilish, recovery va RBAC integratsiyasi testlari (S26) |
| Fon vazifalari | Host cron har 5 daqiqada `payments:reconcile` (tools image, `docs/DEPLOY.md`); qayta urinish holati bazada (outbox) | Redis ham, doimiy worker ham kerak emas; vazifalar oz | `pg-boss`, Redis + BullMQ | decisions 2026-12-21 (2026-12-14 dagi pg-boss qismi o'rniga) |
| Telegram bot | Node + TypeScript, `grammY`, webhook | Web bilan bitta til va asboblar; ichki API orqali ishlaydi | Python `aiogram` | decisions (grammY, #34); `bot/package.json` |
| Media | Rasm fayllari VPS volume da, `sharp` bilan siqish (WebP, o'lchamlar), saqlash interfeysi orqali | Pilot uchun oddiy; keyin S3-mos saqlashga ko'chirish oson | Darhol S3-mos (MinIO / bulut) | **TAKLIF** |
| Xarita | Bazadagi poligonlardan SVG chizish; muharrir — brauzerda SVG ustida o'z komponent | Qavat va zona — ma'lumot (decisions 2026-12-14) | Indoor-map SaaS | decisions 2026-12-14 (kutubxona RESEARCH 2-qismda) |
| Analitika | O'z `events` jadvali (server tomonda yoziladi) | QR va kanal bo'yicha aniq hisob, shaxsiy ma'lumot bizda | Google Analytics (QR atributsiyasi qiyin) | tasdiqlandi (#34); Stage 7 A da `events` o'rniga soatlik `site_stats`, shaxsiy ma'lumotsiz (decisions 2026-12-20) |
| To'lov (R2) | Provayder adapteri: Payme Merchant API, Click Shop API | Har do'kon o'z kalitlari bilan | Agregator + split | decisions 2026-12-14 |
| Hosting | Alohida server (VPS) faqat mall portal uchun; bitta Docker Compose stack, Caddy | Boshqa loyiha bilan resurs va nosozlik bo'lishmaydi | Boshqa loyiha bilan umumiy VPS | decisions 2026-12-14 (#35); Stage 7 D: `infra/prod` (compose, Caddyfile, zaxira), `web/Dockerfile` — server hali yo'q |
| Monitoring | `/health`, tashqi uptime tekshiruvi, xatolar logi; Sentry (ixtiyoriy) | 99.5% maqsadini kuzatish | — | **TAKLIF** |

## 3. Ma'lumotlar modeli

Umumiy qoidalar:
- Kalitlar `uuid`; har jadvalda `created_at`, `updated_at`.
- 3 tildagi matn `jsonb`: `{"uz": "...", "cy": "...", "ru": "..."}` (kirill bo'sh bo'lsa lotindan transliteratsiya, #22).
- Pul — `bigint` tiyinda (kasr xatosi bo'lmasin).
- Ijarachiga tegishli har jadvalda `store_id` bor; har so'rov serverda `store_id` va ruxsat bo'yicha filtrlanadi.

### 3.1 R1: portal

```mermaid
erDiagram
  USERS ||--o{ STORE_MEMBERS : "a'zo"
  STORES ||--o{ STORE_MEMBERS : ""
  STORES ||--|| STORE_PERMISSIONS : "ruxsatlar"
  STORES }o--o{ CATEGORIES : "store_categories"
  STORES ||--o{ PRODUCTS : ""
  PRODUCTS ||--o{ PRODUCT_VARIANTS : ""
  PRODUCTS ||--o{ PRODUCT_IMAGES : ""
  STORES ||--o{ PROMOTIONS : ""
  PROMOTIONS }o--o{ PRODUCTS : "promotion_products"
  STORES ||--o{ PROMO_CODES : ""
  FLOORS ||--o{ ZONES : ""
  MAP_VERSIONS ||--o{ ZONES : ""
  ZONES }o--o| STORES : "store_id"
  ZONES ||--o| QR_POINTS : ""
  STORES ||--o{ EXTERNAL_PROFILES : ""
  USERS ||--o{ CHANGE_REQUESTS : "taklif qiladi"
  USERS ||--o{ AUDIT_LOG : ""
  QR_POINTS ||--o{ EVENTS : "src"
```

| Jadval | Asosiy maydonlar | Izoh |
|---|---|---|
| `users` | **Faqat xodimlar** (markaz va do'konlar): email, parol xeshi, `role` — tur (superadmin · staff · tenant), `role_id` (faqat staff uchun, CHECK), `disabled_at` (kirish o'chirilgan: kira olmaydi, sessiyalari o'chadi), 2FA holati, `telegram_id`, `authz_version`, `invited_by` | Tur — global; staff nima qila olishini `roles` belgilaydi (F48); `role` yoki `role_id` o'zgarsa sessiyalar o'chadi (trigger); do'kon bog'lanishi `store_members` da. O'zi ro'yxatdan o'tolmaydi — faqat superadmin taklifi (F32). Mijozlar alohida `customers` jadvalida |
| `store_members` | user_id, store_id, `is_content_owner` | Bir odam bir nechta do'konda bo'lishi mumkin |
| `store_permissions` | store_id, `content_mode` (store · mall · both), bayroqlar: `can_edit_info`, `can_edit_catalog`, `can_promote`, `can_promo_code`, `can_view_analytics`, `can_view_sales`, `can_manage_payments`, `pickup_enabled`, `delivery_enabled` | F29; superadmin boshqaradi; har ijarachi amalida serverda tekshiriladi |
| `stores` | slug, nomi (jsonb), tavsif (jsonb), logo, telefon, Telegram, ish vaqti (jsonb), `status` (draft · published · hidden), `completeness` (%), `search_text` | F5, F20; `search_text` — lotin+kirill+rus normallashtirilgan, `pg_trgm` indeks |
| `categories` | slug, nomi (jsonb), tartib | F2 |
| `products` | store_id, nomi, tavsif, narx, chegirma narxi, `mxik_code`, `vat_rate`, `status`, `search_text` | F21; MXIK R2 fiskal chek uchun (F30) |
| `product_variants` | product_id, o'lcham/rang, qoldiq, SKU | F21 |
| `product_images` | product_id, fayl yo'li, tartib, alt | F21 |
| `store_photos` | store_id, holat (pending / published / rejected), rad etish sababi, tartib, o'lcham va WebP kengliklari; do'konga 6 tagacha (trigger), RLS: mehmon faqat nashr qilingan do'konning tasdiqlangan rasmini ko'radi | F51 |
| `roles` | Rollar konstruktori: nom (uz/cy/ru), `sections` (catalog / moderation / map → none / view / edit), `system_key` — ichki rollar content_manager va analyst (o'chirib bo'lmaydi, trigger); ishlatilayotgan rol o'chmaydi (FK RESTRICT). RLS: o'qish hammaga (kirish tekshiruvi kontekstdan oldin o'qiydi), yozish faqat markaz xodimi; ilova faqat superadminga ruxsat beradi | F48 |
| `invitations` | Xodim taklifi: `token_hash` (SHA-256, havolaning o'zi saqlanmaydi), email, ism, rol, kim taklif qildi, `expires_at` (72 soat), `accepted_at` / `revoked_at`; bitta email'ga bitta ochiq taklif. RLS yo'q (auth jadvallari kabi), faqat `server/invitations.ts` | F48 |
| `promotions` | `store_id` (NULL = markaz aksiyasi), sarlavha va shart (3 tilda), banner (WebP nusxalar, `/media/p/<banner_id>`), `starts_at`, `ends_at` (Toshkent kunlari, oxiri istisno), `status` (draft/pending/published/hidden), `review_note`, `created_by_id`. Muddat o'tgach worker kerak emas: RLS faqat `now()` sanalar ichida bo'lganini ko'rsatadi. `promotions_guard` trigger: do'kon tekshiruvni chetlab o'tolmaydi, `can_promote` o'chiq bo'lsa yozolmaydi | F6, F9 |
| `promotion_products` | aksiya ↔ tovar; do'kon aksiyasida faqat shu do'kon tovari (trigger), markaz aksiyasida istalgan do'kon tovari | F6 |
| `promo_codes` | `store_id` (NULL = markaz kodi, hamma do'konda ishlaydi), `promotion_id` (ixtiyoriy), `code` (savdo markazi bo'yicha yagona, A–Z 0–9 -, 4–20), `kind` percent (1–90) / amount (1 000–100 mln so'm), `starts_at`/`ends_at` (Toshkent kunlari), `max_uses`, `uses`, `active`. `uses` faqat ishlatish triggeri orqali o'zgaradi (GUC), CHECK `uses <= max_uses`. RLS: kod ommaviy emas; faqat ko'rinadigan aksiyaga bog'langan faol kod saytda chiqadi | F27 |
| `promo_redemptions` | Kassada ishlatish: kod, qaysi do'kon, kanal (till/online), xarid summasi, chegirma, kim. `promo_redemptions_apply` (SECURITY DEFINER) kod qatorini qulflaydi, amal qilishini tekshiradi va `uses` ni oshiradi — 10 ta parallel ishlatishda limit 3 bo'lsa aynan 3 tasi o'tadi. Qator o'zgarmaydi va o'chmaydi | F27 |
| `floors` | nomi (jsonb), `sort_order`, fon rejasi rasmi, o'lcham | F4, F18; soni cheklanmagan |
| `map_versions` | `status` (draft · published · archived), muallif, nashr vaqti | F18; ommaviy xarita faqat `published` ni ko'radi |
| `zones` | map_version_id, floor_id, `type` (store · empty · service · entrance · lift · escalator · qr · parking), `polygon` (jsonb nuqtalar), store_id (null bo'lishi mumkin), yorliq | F4, F18 |
| `qr_points` | `code` (stikerda, a–z 0–9 -, 3–32, yagona, o'zgarmaydi — trigger), `zone_key` (e'lon qilingan xarita hujjatidagi qr/entrance zona kaliti; yangi xaritada yo'qolsa admin ogohlantiradi), `label` (3 tilda), `target` site · bot · choice, `active`. Bosilgan havola `[sayt]/q/<code>` (til telefondan). RLS: ommaga faqat faol nuqta, yozish faqat markaz xodimi; ilovada "Xarita" bo'limi huquqi | F15a, F19 |
| `qr_scans` | point_id, `channel` site · bot, vaqt. Shaxsiy ma'lumot yo'q. Har tashrif buyuruvchi + stiker uchun 10 daqiqada 1 ta hisob (rate limit). Ommaga faqat INSERT (faol nuqtaga), o'qish faqat xodim; qator o'zgarmaydi; skaneri bor nuqta o'chirilmaydi (FK RESTRICT), faqat o'chiriladi (`active=false`) | F19 |
| `screens` | `name`, `kind` kiosk · display, `orientation` portrait · landscape, `zone_key` (kiosk uchun "Siz shu yerdasiz"), `active`, `last_seen_at` (onlayn = oxirgi 3 daqiqa), yaratuvchi. RLS: xodim (bo'lim "screens") o'qiydi va yozadi; qurilma (`app.screen_id`) faqat o'z qatorini o'qiydi va faqat `last_seen_at` ni o'zgartiradi (trigger) | F34 (Stage 5 A) |
| `screen_pairings` | screen_id, `code_hash` (8 raqamli kodning SHA-256 i, kodning o'zi saqlanmaydi), `expires_at` (15 daqiqa), `used_at`. Bir marta ishlaydi; yangi kod eskisini bekor qiladi | F34 |
| `screen_tokens` | screen_id, `token_hash` (32 baytli tasodifiy tokenning SHA-256 i), `revoked_at`, `last_used_at`. Token qurilmada `__Host-screen` httpOnly cookie da; "Uzish" barcha tokenlarni bekor qiladi | F34 |
| `ad_items` | `title`, `media_kind` image · video, `media_file` (`<uuid>.webp|mp4|webm`, `MEDIA_ROOT/public/a/`), `media_bytes`, `orientation`, `duration_s` (rasm 3–120 s; video oxirigacha), `store_id` (ekranda do'kon nomi, raqami, qavati), `starts_at`/`ends_at` (ixtiyoriy, Toshkent kunlari), `active`. RLS: xodim; qurilma faqat o'z pleylistidagi reklamani o'qiydi | F34, F36 (Stage 5 B) |
| `playlists` | `name`. Unga ishora qiluvchi ekranlar (`screens.playlist_id`) bitta guruh. RLS: xodim; qurilma faqat o'z pleylistini | F34 |
| `playlist_items` | playlist_id, ad_item_id, `position` (yagona; reklama takrorlanishi mumkin). Saqlashda butun navbat almashtiriladi | F34 |
| `external_profiles` | store_id (null = markaz), `kind` (instagram · telegram · google · yandex), URL | F28 |
| `change_requests` | store_id, muallif, `entity` + `entity_id`, `payload` (jsonb farq), `status` (pending · approved · rejected), ko'rib chiquvchi, izoh | F9 moderatsiya; tasdiqlangach haqiqiy jadvalga yoziladi |
| `audit_log` | actor, amal, ob'ekt, oldingi/yangi qiymat (sirlarsiz), IP, vaqt | F11; faqat qo'shiladi |
| `events` | `type` (page_view · search · store_view · contact_click · promo_view · qr_scan · bot_command), store_id, `source` (direct · qr · bot · utm), qr_code, sessiya xeshi, vaqt | F12, F19; IP saqlanmaydi |

### 3.2 R2: savdo

```mermaid
erDiagram
  STORES ||--o{ PAYMENT_CREDENTIALS : "versiyalar"
  PAYMENT_CREDENTIALS ||--o{ PAYMENT_CREDENTIAL_EVENTS : "tarix"
  STORES ||--o{ FULFILMENT_FLOWS : "olib ketish / yetkazish"
  FULFILMENT_FLOWS ||--o{ FLOW_STEPS : "bosqichlar"
  CUSTOMERS ||--o{ ORDERS : ""
  STORES ||--o{ ORDERS : ""
  ORDERS ||--o{ ORDER_ITEMS : ""
  ORDERS ||--o{ ORDER_STATUS_HISTORY : ""
  ORDERS ||--o{ TRANSACTIONS : ""
  PAYMENT_CREDENTIALS ||--o{ TRANSACTIONS : "qaysi kalit"
  TRANSACTIONS ||--o| FISCAL_RECEIPTS : ""
  ORDERS ||--o{ RETURN_REQUESTS : ""
  RETURN_POLICIES ||--o{ RETURN_REQUESTS : "qaysi qoida"
  ORDERS ||--o| REVIEWS : "faqat xaridor"
  CUSTOMERS ||--o{ STORE_CUSTOMERS : "do'kon mijozi"
  STORES ||--o{ STORE_CUSTOMERS : ""
```

| Jadval | Asosiy maydonlar | Izoh |
|---|---|---|
| `customers` | telefon (tasdiqlangan), ism, `telegram_id` (ixtiyoriy), til, shartlarga rozilik vaqti, `notifications_on` (sukut bo'yicha yoqilgan; obunadan chiqsa o'chadi), holat | Faqat saytda ro'yxatdan o'tadi (F32); xodimlar jadvalidan butunlay alohida, alohida sessiya |
| `store_customers` | store_id, customer_id, `first_order_at`, `last_order_at`, `orders_count`, `total_spent`, `returns_count`, `source` (order · follow) | F33; amalda jadval emas: `store_customers(store_id)` SECURITY DEFINER funksiyasi buyurtma va sotuvlardan hisoblaydi (4.6b); RLS bilan faqat o'z do'koni; eksport `can_export_customers` ruxsati bilan |
| `payment_credentials`, `payment_credential_events` | 5.1-bo'limga qarang | F31 |
| `fulfilment_flows` | `method` (pickup · delivery), `scope` (global yoki store_id), `enabled` | F23; superadmin yoqadi |
| `flow_steps` | flow_id, tartib, kod (`new` · `paid` · `ready` · `picked_up`…), nomi (jsonb), mijozga xabar | F23; jarayon sxemasini superadmin yozadi |
| `orders` | raqam, store_id, customer_id, `method`, joriy qadam, summa, chegirma, promo_code_id, kanal (site · bot), olib ketish kodi | F23; bir buyurtma — bitta do'kon |
| `order_items` | order_id, product/variant, nom va narx **nusxasi**, soni, MXIK | Narx keyin o'zgarsa ham buyurtma o'zgarmaydi |
| `order_status_history` | order_id, qadam, kim, vaqt | Holat tarixi |
| `transactions` | order_id, provider, `credential_id`, provayder ID, summa, `status`, `idempotency_key`, xom webhook (sirlarsiz) | F22; webhook shu kalit versiyasi bilan tekshiriladi |
| `fiscal_receipts` | transaction_id, chek ID, fiskal belgi, QR havola, `status`, urinishlar | F30; `payments:reconcile` cron qayta yuboradi (outbox) |
| `return_policies` | `scope` (mall · store_id), muddat (kun), shartlar (jsonb), versiya | F24; do'kon siyosati markaz minimumidan kam bo'la olmaydi (serverda tekshiriladi) |
| `return_requests` | order_id, items, sabab (`dislike` · `wrong_size` · `defect` · `other`), tavsif, rasmlar, `status`, qaytarilgan summa | F24 |
| `reviews` | order_id (unique), store_id, baho 1–5, matn, `status` (pending · published · hidden), do'kon javobi | F25; faqat yakunlangan buyurtma egasi yozadi |

Savdo jurnali (F26) alohida jadval emas: `orders` + `order_items` + `transactions` + `return_requests`
ustidagi **view** (do'kon uchun `store_id` filtri bilan), eksport CSV/Excel.

## 4. Asosiy oqimlar (flows)

### 4.1 Ijarachi o'zgarishi → moderatsiya → nashr (F8, F9, F29)
```mermaid
sequenceDiagram
  actor T as Ijarachi
  participant W as Next.js
  participant DB as PostgreSQL
  actor M as Kontent-menejer
  T->>W: Tovar narxi / aksiya o'zgarishi
  W->>W: Sessiya, rol, store_members, store_permissions tekshiruvi
  W->>DB: change_requests (pending) + audit_log
  M->>W: Moderatsiya navbati
  M->>W: Tasdiqlash
  W->>DB: Haqiqiy jadvalga yozish, status=approved, audit_log
  W-->>T: Bildirishnoma (kabinet / bot)
```
`content_mode = mall` bo'lsa, ijarachi tahrir qila olmaydi; markaz xodimi to'g'ridan-to'g'ri yozadi (audit bilan).

### 4.2 Xarita muharriri: qoralama → nashr (F18)
1. Superadmin `draft` xarita versiyasini ochadi (oxirgi `published` nusxasi).
2. Qavat qo'shadi yoki tartiblaydi, fon rejasini yuklaydi, zonalarni chizadi va do'konga bog'laydi.
3. Tekshiruv: bog'lanmagan do'kon zonasi, ustma-ust zonalar, bitta do'kon ikki joyda — xato yoki ogohlantirish.
4. Nashr: tranzaksiyada `draft → published`, eski `published → archived`, sahifa keshi yangilanadi.
5. Xato bo'lsa, oldingi versiyani qayta nashr qilish (rollback).

### 4.3 QR skan → sayt yoki bot → analitika (F15a, F19)
```mermaid
sequenceDiagram
  actor U as Mehmon
  participant W as Next.js
  participant B as Bot
  participant DB as PostgreSQL
  U->>W: /q/qr-03 (stikerdagi QR)
  W->>DB: events: qr_scan (qr-03)
  W-->>U: Tanlov: "Saytda ochish" / "Telegramda ochish"
  alt Sayt
    U->>W: /uz/map?from=qr-03
    W-->>U: Xarita, "Siz shu yerdasiz" belgisi
  else Bot
    U->>B: t.me/BOT?start=qr-03
    B->>W: POST /api/internal/events (servis tokeni)
    B-->>U: Menyu + "Siz shu yerdasiz"
  end
```

**Stage 7 A da qilindi (2026-12-20):** asl rejadagi `events` jadvali va `/api/internal/events` o'rniga soatlik hisoblagich `site_stats` (kun, soat, tur, manba, do'kon, qidiruv so'zi, son) — shaxsiy ma'lumotsiz (decisions 2026-12-20). Sayt: brauzer `POST /api/e` (`sendBeacon`, faqat o'z `Origin`, ≤ 1 KB, manzil va umumiy limit) → `site_stat_add()` (SECURITY DEFINER: tur va manba yopiq ro'yxatdan, do'kon faqat nashr qilingan, soatlik shift, kuniga 3000 ta yangi so'z). Manba bir marta aniqlanadi: `?src=qr-…|kiosk|bot`, keyin `utm_source`, keyin referrer. Bot: ichki API qidiruv, do'kon kartochkasi va aksiyalar ro'yxatini `source = bot` bilan sanaydi. QR skanlari avvalgidek `qr_scans` da, ekran/kiosk — `screen_stats` da. Admin "Analitika" (`analytics` bo'limi) hammasini 7/30/90 kun, kun/hafta/oy bo'yicha ko'rsatadi.

### 4.4 Bot so'rovi (F7)
**Stage 6 da qilindi (2026-12-20):** bot Node 20 + grammY (`bot/`, #34 qarori: Python/aiogram o'rniga), webhook `X-Telegram-Bot-Api-Secret-Token` bilan tekshiriladi. Ichki API bitta yo'l: `/api/internal/bot/{stores,stores/<slug>,promotions,qr/<code>,me}` (GET) va `link`, `unlink` (POST) — `Authorization: Bearer BOT_SERVICE_TOKEN`, har so'rovda `tg` (Telegram id) va u bo'yicha limit (40/daqiqa). Ijarachi: kabinet → Xavfsizlik → "Telegram bot" bir martalik havola (`t.me/<bot>?start=link-<24 belgi>`, 15 daqiqa, faqat SHA-256 saqlanadi) → `telegram_links` (`telegram_link_claim()`, SECURITY DEFINER). Ruxsat bog'lanishda saqlanmaydi: `me` har safar foydalanuvchi, a'zolik va `store_permissions` ni o'qiydi (S20). R1 da ijarachi bot orqali faqat o'qiydi (do'kon holati, aksiyalari); yozish kabinetda (#86). Til tanlovi bot xotirasida (qayta ishga tushsa Telegram tili). Quyidagi asl reja tarix uchun qoldirildi.


Telegram → Caddy → `bot` (`X-Telegram-Bot-Api-Secret-Token` tekshiruvi) → Next.js `GET /api/internal/stores?q=…`
(servis tokeni, faqat o'qish va hodisa yozish huquqi) → javob → bot xabari va "Saytni ochish" tugmasi.
Bot har so'rovda foydalanuvchining `telegram_id` sini yuboradi; ruxsat Next.js da **har safar bazadan** tekshiriladi, bot o'zida ruxsat saqlamaydi.
Ijarachi rejimi: bot foydalanuvchining `telegram_id` si `users` ga bog'langan bo'lsa, o'zgarish 4.1 oqimiga tushadi.

### 4.5 Buyurtma va to'lov (R2: F22, F23, F30, F31)
```mermaid
sequenceDiagram
  actor C as Xaridor
  participant W as Next.js
  participant DB as PostgreSQL
  participant P as Payme/Click (do'kon hisobi)
  participant J as Worker
  C->>W: Savat → buyurtma (olib ketish)
  W->>DB: Narx va chegirma serverda hisoblanadi, orders (new)
  W->>DB: Do'konning active kaliti (shifrdan faqat xotirada ochiladi)
  W->>P: To'lov yaratish (do'kon merchant ID)
  W-->>C: Provayder to'lov sahifasiga yo'naltirish
  C->>P: Karta ma'lumoti (bizga kelmaydi)
  P->>W: Webhook
  W->>W: Imzo — transactions.credential_id kaliti bilan, idempotentlik
  W->>DB: transactions=paid, orders qadami=paid
  W->>J: Fiskal chek vazifasi
  J->>P: Chek ma'lumoti (MXIK, kassa ID), qayta urinish bilan
  J->>DB: fiscal_receipts
  W-->>C: Chek havolasi, olib ketish kodi
```

### 4.6 Qaytarish (R2: F24)
Xaridor buyurtmadan qaytarish so'rovi yuboradi (sabab, tavsif, rasm) → server amaldagi `return_policies`
(do'kon qoidasi yoki markaz minimumi) bo'yicha muddatni tekshiradi → do'kon ko'rib chiqadi → tasdiqlansa
pul **do'konning o'sha provayder hisobi** orqali qaytariladi (cancel/refund) → teskari chek → savdo jurnalida ko'rinadi.

**Amalda (Stage 12, 0.12.0):**
- Jadvallar: `return_policies` (markaz qatori `store_id` NULL + do'kon qatori; `return_days()` kattasini oladi; do'kon minimumdan kam qo'ya olmaydi — trigger), `returns` (requested → approved → refunded; requested → rejected | withdrawn), `return_items`, `reviews`.
- Summa: `paidPerLine` (chegirma qatorlarga) va `refundForLine` (yig'ma jami) — `src/lib/returns.ts`; baza commit da qayta tekshiradi (`returns_money_check`, deferred), bir buyurtmaga so'rovlar advisory lock bilan navbatda.
- Pul: naqd — do'kon "qabul qilindi" bosganda darhol `refunded`; butun onlayn buyurtma — Click reversal (server chaqiradi, xato bo'lsa "qayta urinish"), Payme — do'kon Payme kabinetidan bekor qiladi, `CancelTransaction` → `orderRefunded` qaytarishni yopadi. Olib ketilgan buyurtmani Payme bekor qilishi faqat qabul qilingan to'liq qaytarish bo'lsa ruxsat (`orderRefundable`).
- Ombor: "sotuvga qaytadi" belgilansa `stock_movements` ga `return` harakati (faqat hisobi yuritiladigan tovar).
- Rasm: brauzerda kichraytiriladi (≤950 KB), serverda sharp bilan tekshirilib EXIF siz WebP qilib `MEDIA_ROOT/private/returns/` ga yoziladi; `/api/returns/{id}/photo` faqat xaridor, do'kon yoki markaz (moderatsiya huquqi) uchun, RLS orqali.
- Sharh: bitta buyurtmaga bitta, faqat olib ketgan xaridor (trigger); faqat yulduz darhol, matn — admin "Moderatsiya" da; do'kon faqat javob yozadi.

### 4.6a Kassa va xodimlar (R2: F41, F42, F44)
**Amalda (Stage 13, 0.13.0):**
- Jadvallar: `store_roles` (4 boshlang'ich rol + do'konning o'zi; ruxsat bayroqlari, chegirma chegarasi 0–90 %), `store_staff` (rol, PIN xeshi `scrypt$…`, xato urinishlar, blok vaqti, oylik turi, oklad, KPI %, reja, bonus). `sales` ga `staff_id`, `kpi_percent`, `kpi_uzs`: kassa sotuvida uchalasi va `idem_key` majburiy (CHECK `sales_till`), `kpi_uzs = floor(total × % / 100)` (CHECK `sales_kpi`).
- "To'landi" (`tillSell`): PIN (alohida tranzaksiyada, `FOR UPDATE`, 5 xato → 15 daqiqa blok) → rol va chegirma chegarasi → bitta tranzaksiyada `sales` + `sale_items` + `moveStock(sale)` + audit. Bir xil `idem_key` → birinchi sotuv qaytadi (P2002 ushlanadi). Qoldiq yetmasa `notEnough`.
- Mijoz: kassada aniqlanmaydi — S18 review dan keyin yozilgan telefon mijozga bog'lanmaydi, `customer_by_phone()` olib tashlandi; bog'lash mijoz roziligi bilan (bot QR yoki SMS kod, #94).
- Qaytarish kassada: chek raqami → `planReturnLines` (onlayn bilan bir xil) → `returns` darhol `refunded`, `refund_method` = `terminal` (karta) yoki `cash`; `returns.sale_id`/`return_items.sale_item_id` orqali bitta pul tekshiruvi.
- Oylik (`payrollReport`): oy Toshkent vaqtida; sotuv (chegirmadan keyin) − shu oyda qaytarilganlar; KPI = sotuvlardagi `kpi_uzs` − qaytarishlarning KPI ulushi; oklad (`fixed`/`both`), reja bajarilsa bonus.
- Xodimlarning veb logini yo'q (#94); kassa javobida tannarx yo'q.

### 4.6b Hisobotlar (R2: F26, F33)
**Amalda (Stage 14, 1.0.0):**
- Kabinet "Savdo jurnali" (`/journal`): `sales` + `sale_items` (sayt va kassa), davr Toshkent kunlari bo'yicha (sukut 30 kun, eng ko'pi 366), kanal filtri; jami, chegirma, qaytarilgan, to'lov usuli va kanal ulushi; sahifada 300 qator, faylda 5 000 gacha. CSV: `/api/cabinet/sales-export`.
- Kabinet "Mijozlar" (`/customers`): `store_customers(store_id)` (SECURITY DEFINER, chaqiruvchi do'konini tekshiradi) — faqat shu do'kondan buyurtma qilgan mijozlar (kassa sotuvi hozir mijozga bog'lanmaydi, #94), raqamlar faqat shu do'kon bo'yicha. CSV `/api/cabinet/customers-export` faqat `canExportCustomers` bilan.
- Ikkala bo'lim do'kon `canViewSales` ruxsati bilan ko'rinadi; har eksport `audit_log` ga (`sales.export`, `customers.export`, qatorlar soni). Fayl: `text/csv`, `private, no-store`, `nosniff`; `Sec-Fetch-Site: cross-site` so'rov rad etiladi; 10 ta / 10 daqiqa (savdo), 5 ta / soat (mijozlar).
- CSV qoidalari `src/lib/csv.ts`: BOM, CRLF, `= + - @ \t \r` bilan boshlangan matnga `'`.
- Admin "Savdo hisoboti" (`/sales`, analitika huquqi): har do'kon sotuvi, sayt ulushi, qaytarishlar ulushi, reyting; umumiy to'lov usullari ulushi.

### 4.7 Fon vazifalari
Doimiy worker yo'q: host cron har 5 daqiqada `payments` servisini ishga tushiradi (`npm run payments:reconcile`, `docs/DEPLOY.md`; decisions 2026-12-21).

| Vazifa | Qachon | Holat |
|---|---|---|
| Provayder bilan solishtirish (ATMOS so'rovi) | Har 5 daqiqa (cron) | bor |
| Muddati o'tgan buyurtmalar: to'lanmagan (15 daqiqa) va olib ketilmagan (72 soat) — bekor, bron qaytadi | Har 5 daqiqa (cron) | bor |
| Fiskal chek outbox (Click), oshib boruvchi kutish, 8 urinish | Har 5 daqiqa (cron) | bor |
| Muddati o'tgan aksiya va promokodlar | So'rov paytida sana bo'yicha filtr | bor (alohida vazifa shart emas) |
| `retired` kalit grace muddati tugashi → `revoked` (R2) | Webhook tekshiruvida `grace_until` | jadvalli vazifa **qurilmagan** |
| 30 kundan eski kontent bo'yicha eslatma (F20) | Har kuni | **qurilmagan** |
| Kunlik backup (`pg_dump` + media) | Har kecha | `backup` servisi (`infra/prod/backup`) |

## 5. Xavfsizlik
### 5.0 Umumiy
- **Kirish:** sessiya cookie — 5.0.1 dagi `__Host-` cookie lar; admin va kontent-menejerga TOTP 2FA majburiy; ijarachiga tavsiya; muhim amallar (kalit, ruxsat, rol o'zgarishi) oldidan 2FA qayta tasdig'i.
- **Avtorizatsiya:** har server amalida 3 tekshiruv — rol → `store_members` (shu do'konmi) → `store_permissions` bayrog'i. Brauzerdagi yashirin tugma himoya hisoblanmaydi.
- **Uchta kirish nuqtasi (F32):** `proxy.ts` (Next.js 16 da `middleware` o'rniga) `Host` sarlavhasi bo'yicha so'rovni `(site)` / `admin` / `cabinet` ga yo'naltiradi; noto'g'ri host bilan boshqa bo'limga kirib bo'lmaydi. Har hostning o'z sessiya cookie si (host-only, `Domain` belgilanmaydi, nomlari har xil), shuning uchun mijoz sessiyasi admin yoki kabinetda ishlamaydi. Mijoz va xodim — alohida jadval va alohida kirish oqimi; xodimlar faqat taklif orqali. `admin.[domen]` ga Caddy da IP cheklovi qo'yish mumkin (**ASSUMPTION**: ixtiyoriy).

#### 5.0.1 Sessiya cookie lari (dasturchi, 2026-12-14)

Har ilova (host) o'z cookie sini faqat o'z hostida saqlaydi. Buni `__Host-` prefiksi brauzer darajasida kafolatlaydi: bunday cookie faqat `Secure`, `Path=/` va **`Domain` siz** bo'lsa qabul qilinadi, ya'ni subdomenlarga hech qachon yuborilmaydi.

```http
Set-Cookie: __Host-site_session=TOKEN; Path=/; Secure; HttpOnly; SameSite=Lax      # [domen]
Set-Cookie: __Host-admin_session=TOKEN; Path=/; Secure; HttpOnly; SameSite=Strict  # admin.[domen]
Set-Cookie: __Host-cabinet_session=TOKEN; Path=/; Secure; HttpOnly; SameSite=Strict # kabinet.[domen]
```

- Nomlar har xil — logda va brauzerda qaysi sessiya ekani darhol ko'rinadi.
- Saytda `Lax`: Telegram yoki Instagram havolasidan kelgan mijoz tizimdan chiqib qolmaydi. Admin va kabinetda `Strict`: boshqa saytdan kelgan so'rovga cookie umuman qo'shilmaydi (CSRF ga qarshi qo'shimcha himoya); narxi — tashqi havoladan kirganda bir marta qayta kirish kerak bo'lishi mumkin.
- Hech qaysi cookie ga `Domain=.[domen]` qo'yilmaydi: aks holda cookie barcha subdomenlarga yuboriladi va ajratish buziladi.
- **Amalda (Stage 1 C):** admin va kabinet uchun alohida Better Auth nusxasi (`src/server/auth-options.ts`). Sessiya cookie si `__Host-admin_session` / `__Host-cabinet_session`; Better Auth ning boshqa cookie lari ham `__Host-` bilan: `__Host-admin.two_factor` (2FA qadami), `__Host-admin.session_data`. `sessions.area` ustuni sessiya qaysi kirish nuqtasida yaratilganini saqlaydi; `getStaffSession()` har so'rovda area va **hozirgi** rolni tekshiradi; cookie keshi o'chiq (bekor qilish darhol ishlaydi). Origin/CSRF tekshiruvi har doim yoqiq (test muhitida ham). Rate limit: parol, TOTP, zaxira kod — 5/daqiqa har IP ga; xotirada (bitta server). Mijoz IP si faqat `X-Real-IP` dan olinadi (`AUTH_IP_HEADER`): production da reverse proxy uni haqiqiy mijoz IP si bilan **o'rnatishi** (ustidan yozishi) shart; `X-Forwarded-For` ga ishonilmaydi. Better Auth ning faqat 6 ta endpointi ochiq (kirish, chiqish, sessiya, 2FA yoqish va 2 ta tekshiruv), qolgani 404 — admin 2FA ni o'chira olmaydi. Har area o'z kalitiga ega (HMAC orqali), shuning uchun kabinet cookie si admin da yaroqsiz. Rol yoki `authz_version` o'zgarsa, DB trigger shu foydalanuvchining barcha sessiyalarini o'chiradi.
- Better Auth da cookie nomi, prefiks va atributlari shu jadvalga moslab sozlanadi (Stage 1 C; S28 testi: har cookie da `Domain` yo'qligi va boshqa hostga yuborilmasligi tekshiriladi).
- Lokal ishlashda ham HTTPS (masalan `*.localhost` ga lokal sertifikat), chunki `__Host-` `Secure` siz qabul qilinmaydi.
- **Bot ↔ web:** ichki API faqat servis tokeni bilan, faqat kerakli amallar; Telegram webhook maxfiy tokeni tekshiriladi.
- **Sirlar:** `.env` (DB parol, auth sir, master kalit, bot token, servis token); `NEXT_PUBLIC_*` da sir yo'q.
- **Baza rollari (PostgreSQL foydalanuvchilari, biznes rollari emas):**

  | DB roli | Nima qila oladi | Qaysi env | Qayerda ishlatiladi |
  |---|---|---|---|
  | `db_migrator` | Jadvallar egasi: `CREATE`/`ALTER`/`DROP`, RLS ni chetlab o'tadi | `MIGRATION_DATABASE_URL` | Faqat deploy paytidagi migratsiya qadami; ishlab turgan `web`/`payments` konteynerida **yo'q** |
  | `db_app` | Faqat `SELECT`/`INSERT`/`UPDATE`/`DELETE` (audit jadvallarida faqat `INSERT`/`SELECT`), RLS ga bo'ysunadi | `DATABASE_URL` | `web` va `payments` (cron) |
  | — | Bazaga hech qanday ulanish yo'q | — | `bot` (faqat ichki API) |

  Bu nomlar majmua egasi (superadmin) yoki subdomen bilan bog'liq emas.
- **Infra:** server faqat mall portal uchun (#35). Docker tarmoqlari: `edge` (Caddy, web, bot) va `data` (web, payments, postgres, backup); bot `data` tarmog'ida emas. Har konteynerga xotira/CPU limiti; doimiy ma'lumot nomli volume larda; firewall: faqat 80, 443 va SSH (kalit bilan); PostgreSQL tashqariga ochilmaydi.

**RBAC va tenant isolation (majburiy, dasturchi 2026-12-14).** Asosiy xavf — rol va ijarachi chegarasini chetlab o'tish (permission bypass, eskirgan ruxsat, boshqa do'kon ma'lumotining ochilishi, audit buzilishi). Shuning uchun:
1. **Yagona darvoza:** sayt, kabinet, admin va bot — hammasi Next.js server qatlami orqali. Botda PostgreSQL paroli va `DATABASE_URL` yo'q.
2. **Har amalda qayta tekshiruv:** rol → `store_members` → `store_permissions` har so'rovda bazadan o'qiladi. R1 da ruxsatlar keshlanmaydi.
3. **Darhol bekor qilish:** ruxsat yoki rol o'zgarsa, keyingi so'rov rad etiladi; rol olinganda foydalanuvchi sessiyalari bekor qilinadi. Kelajakda kesh qo'shilsa — `store_permissions.version` va `users.authz_version` bo'yicha invalidatsiya (versiya o'zgarsa kesh yaroqsiz).
4. **Tenant chegarasi:** ijarachiga tegishli har so'rov `store_id` (hujjatlarda `tenant_id` deb ham ataladi) bilan cheklanadi; `store_id` brauzerdan emas, sessiya va `store_members` dan olinadi.
5. **PostgreSQL RLS — ikkinchi qatlam:** ilova `db_app` roli bilan ulanadi (jadval egasi emas, `BYPASSRLS` yo'q); har so'rov tranzaksiyasi boshida `set_config('app.user_id', …, true)`, `app.store_ids`, `app.is_mall_staff` o'rnatiladi; ijarachi jadvallarida siyosat `store_id = ANY(app.store_ids) OR app.is_mall_staff`. Migratsiyalar alohida `db_migrator` roli bilan. Kodda xato bo'lsa ham baza boshqa do'kon qatorini bermaydi.
6. **Audit himoyasi:** `audit_log` va `payment_credential_events` ga `db_app` faqat `INSERT`/`SELECT` qila oladi; `UPDATE`/`DELETE` ni trigger ham rad etadi; har yozuv oldingisining xeshini saqlaydi (zanjir), buzilish tekshiruv skripti bilan aniqlanadi; kunlik nusxa backup ga.

### 5.1 Do'kon to'lov kalitining hayot sikli (PRD F31)

**Jadvallar (taklif):**

| Jadval | Maydonlar | Qoidalar |
|---|---|---|
| `payment_credentials` | `id`, `store_id`, `provider` (payme, click, …), `version` (1, 2, 3…), `status` (`pending` · `active` · `retired` · `revoked`), `secret_ciphertext`, `fingerprint` (ko'rsatish uchun oxirgi 4 belgi yoki xesh), `master_key_id`, `created_by`, `created_at`, `activated_at`, `retired_at`, `grace_until`, `revoked_at`, `revoked_by`, `revoke_reason` | Har `store_id + provider` uchun faqat **bitta** `active` (qisman unique indeks); `version` faqat o'sadi; sir hech qachon ochiq holda saqlanmaydi va qaytarilmaydi |
| `payment_credential_events` | `id`, `credential_id`, `store_id`, `event` (`created` · `tested` · `activated` · `retired` · `revoked` · `grace_expired`), `actor_id`, `at`, `ip`, `reason` | Faqat qo'shiladi (append-only): `UPDATE`/`DELETE` ruxsati yo'q; sir va uning qismi yozilmaydi |
| `transactions` | … + `credential_id` | Webhook aynan shu tranzaksiya yaratilgan kalit versiyasi bilan tekshiriladi |

**Holatlar:**
```mermaid
stateDiagram-v2
  [*] --> pending: yangi kalit kiritildi
  pending --> active: sandbox test o'tdi + 2FA tasdiq
  pending --> revoked: bekor qilindi
  active --> retired: yangi versiya faollashdi
  active --> revoked: sizib chiqdi / shubha
  retired --> revoked: muddat tugadi yoki bekor qilindi
  revoked --> [*]
```

**Almashtirish (rotation):** yangi versiya `pending` → provayderga test so'rovi → 2FA bilan faollashtirish →
eski versiya `retired`: yangi to'lov yaratmaydi, faqat eski tranzaksiyalar webhookini `grace_until` gacha
tekshiradi (**ASSUMPTION**: 72 soat, #33), keyin `revoked`.

**Bekor qilish (revocation):** darhol `revoked`; shu do'kon va provayder bo'yicha yangi to'lovlar
yangi `active` kalit paydo bo'lguncha to'xtaydi; bekor qilingan kalit bilan imzolangan webhook rad
etiladi va superadmin hamda do'kon egasiga ogohlantirish boradi. Kalit sizib chiqsa, tartib:
**bekor qilish → provayder kabinetida kalitni yangilash → yangi versiyani kiritish → tekshirilgan
oxirgi tranzaksiyalarni solishtirish (reconciliation)**.

**Tarix:** `payment_credential_events` superadminga va (F29 ruxsati bo'lsa) do'kon egasiga ko'rinadi;
har hodisa umumiy audit jurnaliga (F11) ham yoziladi.

**Shifrlash:** envelope encryption — har sir alohida ma'lumot kaliti bilan shifrlanadi, u esa
`.env` dagi master kalit bilan; `master_key_id` master kalitni ham versiyalab almashtirishga imkon beradi.

### 5.2 Xavfsizlik tekshiruv ro'yxati (security checklist)

Har band PRD talabi va bosqich bilan bog'langan. Stage tugaganda uning bandlari tekshiriladi.

| # | Band | PRD | Stage |
|---|---|---|---|
| S1 | Sirlar faqat `.env` da; `.env.example` bo'sh qiymatlar bilan; `NEXT_PUBLIC_*` da sir yo'q | NFR Xavfsizlik | 1 |
| S2 | HTTPS; sessiya cookie lari `__Host-` prefiksi bilan (`Secure`, `HttpOnly`, `Path=/`, `Domain` siz); sayt `Lax`, admin/kabinet `Strict` | NFR Xavfsizlik | 1, 7 |
| S3 | Admin uchun majburiy 2FA; ijarachiga tavsiya | F14 | 1 |
| S4 | Login, OTP, forma va ochiq API da rate limiting | NFR Xavfsizlik | 1 |
| S5 | Rolga asoslangan kirish va do'kon ruxsatlari faqat serverda tekshiriladi; ijarachi izolyatsiyasi testlari | F10, F29, NFR Ijarachi izolyatsiyasi | 1, 2 |
| S6 | Kiritilgan ma'lumot tekshiriladi; SQL faqat parametrli; yuklangan rasm turi va hajmi tekshiriladi | NFR Xavfsizlik | 2 |
| S7 | Audit jurnali: kim, qachon, nimani o'zgartirdi | F11 | 7 |
| S8 | Bot webhook maxfiy tokeni tekshiriladi; bot token faqat `.env` da | F7 | 6 |
| S9 | Do'kon to'lov kalitlari shifrlangan (envelope), logga va brauzerga chiqmaydi | F22, F31 | 8 |
| S10 | Kalit versiyalari, bitta `active`, almashtirish va `grace_until` | F31 | 8 |
| S11 | Kalitni bekor qilish darhol ishlaydi; bekor qilingan kalit webhooki rad etiladi (test bilan) | F31 | 8 |
| S12 | Kalit tarixi append-only; o'zgartirish 2FA qayta tasdig'i bilan | F31, F14 | 8 |
| S13 | Webhook imzosi tranzaksiya kaliti bilan tekshiriladi; idempotentlik (bir webhook ikki marta ishlamaydi) | F22 | 8 |
| S14 | Summa serverda hisoblanadi; brauzerdan kelgan narxga ishonilmaydi | F22, F23 | 10 |
| S15 | Karta ma'lumoti bizda saqlanmaydi (faqat provayder sahifasi) | F22 | 8 |
| S16 | Shaxsiy ma'lumot: faqat zarur maydonlar, rozilik, o'chirish imkoni | NFR Shaxsiy ma'lumot | 2, 10 |
| S17 | Backup shifrlangan va tiklash sinab ko'rilgan | NFR Ishonchlilik | 7 |
| S18 | To'lov va auth kodi mustaqil review dan o'tadi; topilganlar yopiladi | AGENTS.md 7 | 14 |
| S19 | Har amalda ruxsat serverda qayta tekshiriladi (rol → a'zolik → do'kon ruxsati); R1 da ruxsat keshi yo'q | F29, NFR Ijarachi izolyatsiyasi | 1, 2 |
| S20 | Ruxsat bekor qilinsa keyingi so'rov rad etiladi; rol olinsa sessiyalar bekor qilinadi (test bilan, web va bot uchun) | F29, F14 | 2, 6 |
| S21 | Kesh qo'shilsa — versiya bo'yicha invalidatsiya (`authz_version`) | F29 | keyin |
| S22 | Har ijarachi so'rovi `store_id` bilan cheklanadi; `store_id` sessiyadan olinadi; boshqa do'kon ma'lumotiga kirish testlari | NFR Ijarachi izolyatsiyasi | 1, 2 |
| S23 | PostgreSQL RLS: `db_app` roli, `BYPASSRLS` yo'q, ijarachi jadvallarida siyosat; RLS testlari | NFR Ijarachi izolyatsiyasi | 1 |
| S24 | Botda PostgreSQL paroli yo'q; bot `data` tarmog'ida emas; faqat ichki API va servis tokeni | F7 | 6 |
| S25 | Audit log o'zgartirishdan himoyalangan: faqat INSERT, trigger, xesh zanjiri, kunlik nusxa | F11 | 1, 7 |
| S26 | Better Auth: 2FA, sessiyani bekor qilish, recovery kodlari va server-side RBAC integratsiyasi alohida testlar bilan | F14 | 1 |
| S27 | Server: alohida stack, nomli volume lar, firewall (80/443/SSH), konteyner resurs limitlari | NFR Ishonchlilik | 7 |
| S28 | Uchta host: `__Host-site_session` / `__Host-admin_session` / `__Host-cabinet_session`; `Domain` yo'q; mijoz sessiyasi admin/kabinetda rad etiladi (test bilan) | F32 | 1 |
| S29 | Xodim akkauntlari faqat superadmin taklifi bilan; ochiq ro'yxat faqat saytda va faqat `customers` uchun; ro'yxat va OTP da rate limiting | F32 | 1, 10 |
| S30 | Do'kon mijozlar bazasi: faqat o'z `store_customers` (RLS); eksport ruxsat bilan va audit ga yoziladi; reklama/aksiya yuborishda do'kon roziligi talab qilinmaydi, obunadan chiqish hurmat qilinadi | F33, F29 | 14 |

**Holat (2026-12-21, 1.0.0):** R2 tugadi: S9–S15, S18 bajarildi; S16 bajarildi (1.1.0: `customer_erase()`, `customer-rights.db.test.ts`); S30 bajarildi (1.4.0: obuna, bir bosishda chiqish, `campaigns.db.test.ts`). S18 mustaqil review (to'lov, auth, buyurtma, qaytarish, kassa, hisobot va SQL) — 1 o'rta, 5 past, hammasi tuzatildi va test bilan (decisions.md). S30: `store_customers()` (SECURITY DEFINER, chaqiruvchi do'konini tekshiradi), eksport `canExportCustomers` bilan va audit ga.

**Holat (2026-12-21, 0.8.0):** S9–S13 va S15 Stage 8 da bajarildi va testlangan (`payments.db.test.ts`, `payme.test.ts`, `click.test.ts`, `payment-crypto.test.ts`). Webhook bazada do'kon konteksti bilan ishlaydi (`app_store_ids()` = URL dagi do'kon), do'kon esa faqat to'g'ri kalit bilan isbotlanadi. S14 Stage 10 da (buyurtma summasi).

**Ombor (2026-12-21, 0.9.0):** `product_variants` → `stock_levels` (trigger bilan, CHECK: `on_hand ≥ 0`, `reserved ≤ on_hand`) ← `stock_movements` (append-only; `receipt`, `sale`, `return`, `adjust`, `count`, `reserve`, `release`, `fulfil`; `idem_key` takrorni to'xtatadi). Keyingi bosqichlar qoldiqni faqat `moveStock()` orqali o'zgartiradi. Sayt uchun `variant_availability()` — faqat in/low/out.

**Buyurtma va savdo (2026-12-21, 0.10.0):** `customers` (telefon, `customer_sign_in()` definer) ← `customer_otps` (HMAC kod, urinishlar) va `customer_sessions` (token SHA-256, cookie `__Host-site_session`); RLS uchun `app_customer_id()`. `orders` (holat: `pending_payment → new → ready → picked_up`, yoki `cancelled`; `orders_guard` o'tishlarni va o'zgarmas maydonlarni tekshiradi) → `order_items` (narx va nom buyurtma paytidagi nusxa) → bron `stock_movements` orqali (`reserve`/`release`/`fulfil`). `payments.order_id` — onlayn to'lov webhooki `orderPaid()` bilan buyurtmani "yangi" qiladi; yopilgan buyurtmaga pul qabul qilinmaydi. Topshirishda `sales` + `sale_items` (kanal `online`/`till`, to'lov usuli: payme, click, atmos, cash, uzcard, humo, visa, mastercard, click_qr, payme_qr) — ilova uchun faqat INSERT. Muddati o'tgan buyurtmalarni `payments:reconcile` bekor qiladi.

**Fiskal chek (2026-12-21, 0.11.0):** `products.mxik/package_code/vat_percent` → buyurtma qatoriga nusxa. Payme: `payments.receipt` = `detail` (CheckPerformTransaction javobida). To'lov "paid" bo'lgan tranzaksiyada `fiscal_receipts` qatori (outbox): payme → `provider`, click → `queued` → ishchi (`runFiscal`, cron) → `sent`/`issued` (+ `receipt_url`) yoki 8 urinishdan keyin `failed`; atmos → `manual` (#92). Yuborilgan qatorlar (`items`, `total_tiyin`) o'zgarmaydi (trigger), o'chirilmaydi.

## 6. Papkalar tuzilmasi

Haqiqiy tuzilma (2026-12-21, 1.0.x); yuqori ikki daraja va asosiy fayllar.

```text
mall-portal/
├── web/                         # Next.js ilova (sayt, admin, kabinet, ekran, API)
│   ├── prisma/                  # schema.prisma, migrations/ (RLS, trigger, SECURITY DEFINER funksiyalar SQL da)
│   ├── messages/                # uz.json, cy.json, ru.json (next-intl)
│   ├── scripts/                 # create-staff.mts, payments-reconcile.mts (cron), seed-demo-map.mts
│   ├── public/                  # screen-sw.js va statik fayllar
│   ├── src/
│   │   ├── proxy.ts             # Host bo'yicha site / admin / cabinet / screen ga yo'naltirish
│   │   ├── app/
│   │   │   ├── [locale]/        # uz · cy · ru: site/, admin/, cabinet/, screen/
│   │   │   ├── api/             # admin, auth, cabinet, e (beacon), internal/bot, pay/{payme,click}, returns, screen
│   │   │   ├── health/          # GET /health → 200 + VERSION
│   │   │   ├── media/           # /media/... rasm va video fayllari
│   │   │   └── robots.txt/  sitemap.xml/
│   │   ├── server/              # faqat serverda (server-only): auth, orders, payments, fiscal, till, reports, ...; *.db.test.ts
│   │   ├── lib/                 # sof mantiq va testlari: payme.ts, click.ts, routing.ts, csv.ts, kiosk.ts, map/, ...
│   │   ├── components/          # admin, cabinet, map, map-editor, screens, shop, till, ui, ...
│   │   ├── i18n/                # request.ts
│   │   ├── generated/           # Prisma client (generatsiya)
│   │   └── test/
│   ├── Dockerfile
│   └── package.json
├── bot/                         # Node + grammY (TypeScript)
│   ├── src/                     # main.ts, bot.ts, server.ts (webhook), api.ts (ichki API mijozi), i18n.ts, config.ts
│   ├── Dockerfile
│   └── package.json
├── infra/
│   ├── docker-compose.dev.yml   # lokal PostgreSQL
│   ├── postgres/init/           # 01-roles.sh: db_migrator, db_app
│   ├── prod/                    # docker-compose.yml (proxy, web, bot, db, tools, payments, backup), Caddyfile, backup/
│   └── kiosk/                   # Ubuntu + cage + Chromium kiosk: install.sh, files/
├── scripts/                     # docs_check.py, security_check.py, check_staged.py, smoke.sh, git-hooks/, tests/
├── docs/  ai-log/  guide/  projects/
├── AGENTS.md  CLAUDE.md  VERSION  CHANGELOG.md  TODOS.md  README.md
```

**Qoida:** `src/server/` dagi kod brauzer to'plamiga tushmasligi kerak (`server-only` importi). Sirlar va
do'kon kalitlari faqat shu papkadagi kodda ochiladi.

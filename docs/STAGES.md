# Rivojlanish bosqichlari (Stages)

> Faza 3 da tuziladi. Har bosqich 1–3 kunlik ish. Har bosqich oxirida: VERSION + CHANGELOG + `docs_check.py` + git tag.

**Tuzilma:** Reliz (R1, R2) → Stage (1–3 kunlik bosqich, o'z versiyasi bilan) → A/B/C/D qadamlar
(har qadam — bitta kichik, ishlaydigan commit yoki commitlar to'plami).
Talab qaysi F-raqamdan kelgani qavsda (`docs/PRD.md` v0.6).

> **Holat:** R1 va R2 bajarildi (1.0.x); R3 — taklif.

---

## R1 — Portal (~17 kun): katalog, xarita, ekran va kiosk, QR, bot, sayt · 0.1.0 → 0.7.0

### Stage 1 — Skelet, baza, kirish · 0.1.0 · 2 kun
**Maqsad:** loyiha ishga tushadi, baza bor, admin 2FA bilan kiradi, server sog'lig'i tekshiriladi.
- **A.** Next.js loyiha, 3 kirish nuqtasi `Host` bo'yicha (`[domen]`, `admin.`, `kabinet.`) va host-only cookie lar, 3 til (lotin, kirill, rus) uchun i18n asosi, dizayn tokenlari (v3 palitra) (F32; S28).
- **B.** PostgreSQL sxemasi va migratsiyalar (Prisma): do'kon, kategoriya, qavat, zona, aksiya, foydalanuvchi, rol, do'kon ruxsatlari (F10, F29); DB rollari `db_migrator`/`db_app`, RLS siyosatlari, himoyalangan `audit_log` (S23, S25).
- **C.** Kirish (Better Auth): xodimlar faqat superadmin taklifi bilan (S29); rollar (superadmin, kontent-menejer, ijarachi, analitik), admin uchun majburiy 2FA, recovery kodlari, sessiyani bekor qilish, rate limiting; har amalda server-side ruxsat tekshiruvi (F14; S19, S22, S26).
- **D.** `GET /health` (200 + versiya), CI (lint + test), `.env.example`.

**Tayyor deb hisoblanadi (Definition of Done):**
- [x] lokalda ishlaydi, admin 2FA bilan kiradi
- [x] ARCHITECTURE 5.2 dagi S1, S3, S4, S19, S22, S23, S25, S26 bandlari bajarildi (testlar bilan)
- [x] migratsiya va kirish testlari bor
- [x] VERSION = 0.1.0, CHANGELOG yozildi, `git tag -a v0.1.0` (tag PR #2 merge qilingach main da)

### Stage 2 — Do'konlar, katalog, ruxsatlar · 0.2.0 · 3 kun
**Maqsad:** markaz va do'kon kontentni kiritadi, ommaviy sahifalar ko'rsatadi.
- **0.** Dizayn tizimi (#40): kunduzgi va tungi mavzu tokenlari, avtomatik tungi rejim, shrift, glass komponentlar (tugma, panel, chip, teg); bosh sahifa konsept v2 bo'yicha; xodimlar sahifalari yangi tokenlarda (F37).
- **A.** Admin: do'kon va kategoriya CRUD, kartochka standarti va to'liqlik foizi (F5, F10, F20).
- **B.** Do'kon katalogi yangi v3 dizaynda (#52): ish rejimi tokenlari va sidebar (admin, kabinet); tovar, **katta rasmlar** (2K/4K asl nusxa + avtomatik o'lchamlar, sifat belgisi, F38), **rasm tasmasida sudrab saralash** (F39), narx, chegirma narxi, MXIK kod, mavjudlik; moderatsiya navbati (F8, F9, F21). Variantlar (o'lcham/rang) va qoldiq soni — Stage 9 ombor jurnali bilan (R2 tartibi 2026-12-21).
- **C.** Superadmin ruxsatlar matritsasi: har do'kon nimani tahrirlaydi/ko'radi; kontentni kim yuritadi (F29). *(Bo'limlar va rollar konstruktori F48 — Stage 3 ga ko'chirildi, decisions 2026-12-14.)*
- **D.** Ommaviy sahifalar: bosh sahifa, do'konlar ro'yxati, do'kon sahifasi; lotin/kirill/rus qidiruv (F1–F3).

**Tayyor deb hisoblanadi:**
- [x] ijarachi faqat o'z do'konini va ruxsat berilgan bo'limlarni ko'radi (test bilan: `rls.db.test.ts`, `store-perms.test.ts`)
- [x] qidiruv lotin va kirillda bir xil natija beradi (test bilan: `search.test.ts`, `directory.test.ts`, `public.db.test.ts`)
- [x] VERSION = 0.2.0, CHANGELOG, `git tag -a v0.2.0`

### Stage 3 — Xarita muharriri va xarita · 0.3.0 · ~5 kun (rejada 3; buyurtmachi talablari 2026-12-15)
**Maqsad:** superadmin dasturchisiz qavatni noldan chizadi, do'konlarni joylaydi va nashr qiladi (qat'iy talab). Maketlar: `docs/design/stage3-plan-v2.html`.
- **A.** Muharrir (1.5 kun): qavat qo'shish/tartiblash/o'chirish; bino konturi; zonani chizish (to'rtburchak, ko'pburchak), surish, o'lchamini o'zgartirish, nuqtalardan shakl, burish; lift, zina, eskalator, WC istalgan joyda; belgilar (WC, info, namozxona, bankomat va h.k.) va emblema/logo; matn; masshtab metrda; shimol yo'nalishi; bekor qilish/qaytarish; fon rasmi ixtiyoriy (F18).
- **B.** Zonani do'konga bog'lash; tekshiruv: bog'lanmagan, ustma-ust, yo'lakka ulanmagan; qoralama → nashr (faqat superadmin), versiyalar, eski versiyadan qoralama; audit (F18, #66).
- **C.** Ommaviy xarita: qavat tanlash, do'konni ajratish, masshtab, telefonda 2 barmoq; do'konda brend nomi + logo + raqam; do'konni bossa — ichki rasmlar va tovarlar paneli; do'kon sahifasida "Xaritada ko'rish" (zonasi bo'lmasa yo'q) (F4, F51, #71, #72).
- **C2.** Kategoriya bo'yicha qavatlar: "Kosmetika" yoki "Ayollar ichki kiyimi" qaysi qavatlarda va har qavatda nechta do'kon; qavatni bossa xaritada yonadi (F50).
- **D.** Marshrut (1 kun): admin yo'laklar tarmog'ini chizadi; qavatlar orasida lift, zina, eskalator orqali eng qisqa yo'l (Dijkstra); 2 tagacha variant; qadamlar tomon bilan (sharq/g'arb), metr va vaqt; "faqat lift" (F15, #69).
- **E.** Rollar konstruktori va xodim taklifi (1 kun; kechiksa keyingi relizga, #70) (F48).

**Tayyor deb hisoblanadi:**
- [x] pilot 1-qavat 10–15 do'kon bilan muharrirda yaratildi va nashr qilindi (demo seed qoralamasi, superadmin nashr qildi; decisions.md 2026-12-15)
- [x] 1-qavatdan 3-qavatdagi do'kongacha marshrut to'g'ri (test bilan); qoralama saytda ko'rinmaydi (test bilan)
- [x] VERSION = 0.3.0, CHANGELOG, `git tag -a v0.3.0`

### Stage 4 — Rollar konstruktori, aksiyalar, promokod, QR · 0.4.0 · ~3.5 kun (3E shu yerga qo'shildi, dasturchi 2026-12-15)
**Maqsad:** superadmin kod yozmasdan rol ochadi va xodimni havola bilan taklif qiladi; do'kon tovarini aksiyaga qo'yadi; QR nuqtalar ishlaydi va hisoblanadi.
- **E1.** Baza: `roles` jadvali (bo'lim → yo'q/ko'rish/tahrir), `staff_role` = superadmin/staff/tenant, eski content_manager va analyst — ichki rollar; ruxsat tekshiruvi rolga o'tadi (F48).
- **E2.** Admin "Xodimlar va rollar": rol yaratish/tahrirlash (3 tilda nom, bo'limlar), xodimlar ro'yxati, rolni almashtirish, kirishni o'chirish.
- **E3.** Taklif havolasi: bir martalik, 72 soat; ochilganda faqat sahifa, tugma parolni o'rnatadi; keyin 2FA. `staff:create` faqat birinchi superadmin uchun qoladi.
- **A.** Aksiyalar: do'kon o'zi qo'yadi, muddat o'tsa avtomatik nofaol (F6).
- **B.** Promokod: muddat, limit, kim yaratdi (F27).
- **C.** QR nuqtalar: har nuqtaga kod, `?src=qr-…`, "Siz shu yerdasiz" (F15a, F19).
- **D.** Har QR bo'yicha analitika (bot / sayt) (F19).

**Tayyor deb hisoblanadi:**
- [x] muddati o'tgan aksiya ommaga chiqmaydi (test bilan: promotions.db.test.ts)
- [x] yangi rol yaratilib, taklif qilingan xodim faqat ruxsat berilgan bo'limlarni ko'radi (test bilan: staff.db.test.ts, invitations.db.test.ts, roles.db.test.ts)
- [x] VERSION = 0.4.0, CHANGELOG, `git tag -a v0.4.0`

### Stage 5 — Ekranlar va kiosk · 0.5.0 · 3 kun
**Maqsad:** marketing bo'limi barcha ekranlarga reklama chiqaradi; kioskdan do'kon tanlanadi va yo'l QR orqali telefonda davom etadi (#42).
- **A.** `ekran.[domen]`: qurilmani juftlash kodi bilan ro'yxatdan o'tkazish, bekor qilinadigan qurilma tokeni; ekran turi kiosk/display (F34; ARCHITECTURE 1.1 taklifi).
- **B.** Reklama va pleylistlar: video/rasm yuklash, do'kon + qavat + do'kon raqami bog'lanishi, muddat, ekranlar guruhi; Service Worker keshi — internet uzilsa ham aylanadi (F34, F36).
- **B2.** Pleylist shablonlari: ketma-ketlik, davomiylik, fon, aksiya vaqti, kun jadvali; keyingi element oldindan yuklanadi (F49).
- **B3.** Kiosk ilova qobig'i: to'liq ekran va qulf, katalog/rasm/video lokal keshda, rasm ustiga bosilsa to'liq ekranda (F47; texnologiya #59, OS #61).
- **C.** Kiosk: reklama → "Qayerga borasiz?" → do'kon tanlash → xaritada marshrut → QR (sayt yoki bot); tegilmasa reklamaga qaytadi (F35, F15).
- **D.** Ko'rsatish va QR skanerlash statistikasi; kunduzgi/tungi mavzu vaqt bo'yicha (F34, F37).

**Tayyor deb hisoblanadi:**
- [x] bekor qilingan qurilma tokeni bilan pleylist ochilmaydi (test bilan)
- [x] internet o'chirilganda ekran keshdagi pleylistni davom ettiradi
- [x] kioskda rasm almashishi ≤ 20 ms, video almashishida qora kadr yo'q (o'lchov bilan: production build, Chromium, `screen-swap` median 0.4 ms, max 7.4 ms; video readyState 4 bilan ko'rinadi. Haqiqiy kiosk qurilmada B3 da qayta o'lchanadi)
- [x] kiosk qobig'i (B3): Ubuntu 24.04 + cage + Chromium kiosk + systemd, `infra/kiosk`; shellcheck toza, toza `ubuntu:24.04` konteynerida o'rnatish va `systemd-analyze verify` o'tdi. Haqiqiy qurilmadagi tekshiruv ro'yxati `infra/kiosk/README.md` da (qurilma hali yo'q)
- [x] mustaqil xavfsizlik review (2026-12-20): kritik/yuqori yo'q; 2 o'rta va 5 past topilma tuzatildi (decisions.md)
- [x] VERSION = 0.5.0, CHANGELOG, `git tag -a v0.5.0`

### Stage 6 — Telegram bot · 0.6.0 · 2 kun
**Maqsad:** bot sayt bilan bitta bazadan ishlaydi.
- **A.** Bot skeleti, webhook, til tanlash (F7). (Node + grammY, #34 qarori; Python emas.)
- **B.** Do'kon qidirish, aksiyalar, manzil/ish vaqti, aloqa, "Saytni ochish" (F7); `/start store-<slug>` — saytdagi "Telegramda ochish" tugmasidan kelgan foydalanuvchiga shu do'kon kartasi (Stage 3 da qo'shilgan tugma).
- **C.** `/start qr-…` orqali kirish va QR analitikasi (F19).
- **D.** Ijarachi rejimi: o'z do'koni ma'lumoti va aksiyasi (ruxsatlar bo'yicha) (F8, F29).

**Tayyor deb hisoblanadi:**
- [x] bot token faqat `.env` da; webhook so'rovi tekshiriladi (maxfiy sarlavhasiz yoki noto'g'ri bilan 401 — test)
- [x] botda `DATABASE_URL` yo'q; ruxsati olingan ijarachining bot orqali keyingi so'rovi rad etiladi (S20, S24) — DB test: akkaunt o'chirilsa yoki do'kondan olinsa keyingi `me` "noAccess"
- [x] mustaqil xavfsizlik review (2026-12-20): kritik/yuqori yo'q; 1 o'rta va 5 past topilma tuzatildi (decisions.md)
- [x] VERSION = 0.6.0, CHANGELOG, `git tag -a v0.6.0`

### Stage 7 — Analitika, audit, ishga tushirish · 0.7.0 (R1) · 2 kun
**Maqsad:** R1 serverda ishlaydi, orqaga qaytarish (rollback) yozilgan.
- **A.** Hodisalar va hisobotlar: qidiruv, kartochka, aloqa bosish; kun/hafta/oy (F12). ✅ 2026-12-20: `site_stats` (soatlik, shaxsiy ma'lumotsiz), `/api/e` beacon, bot hodisalari, admin "Analitika" (7/30/90 kun; kun/hafta/oy; manbalar, do'konlar, qidiruvlar, topilmaganlar), "analytics" bo'limi rollarda.
- **B.** Audit jurnali (F11); tashqi kanallar, sitemap, SEO (F28). ✅ audit jurnali 2026-12-20: admin "Audit jurnali" (faqat superadmin; filtrlar, sahifalash, xesh zanjirini tekshirish). ✅ SEO va kanallar 2026-12-20: host bo'yicha `robots.txt`, `sitemap.xml` (3 til, hreflang), do'kon sahifasida canonical, Open Graph va JSON-LD, footerda markaz kanallari (`MALL_*_URL`).
- **C.** Deploy alohida serverga: firewall, resurs limitlari, nomli volume lar (S27); `docs/DEPLOY.md` (rollback bilan), `/health` tekshiruvi. ✅ 2026-12-20 (serversiz, lokal sinov bilan): `web/Dockerfile`, `infra/prod` (compose, Caddyfile, zaxira va tiklash mashqi), `docs/DEPLOY.md` to'liq (server tayyorlash, birinchi ishga tushirish, reliz, rollback, zaxira, monitoring). Haqiqiy server — #88 hal bo'lgach.
- **D.** Smoke test, README skrinshotlar, R1 ni buyurtmachiga ko'rsatish. ✅ 2026-12-20: `scripts/smoke.sh` (lokal production serverda hammasi o'tdi), README skrinshotlari; buyurtmachiga ko'rsatish — server bo'lgach.

**Tayyor deb hisoblanadi:**
- [ ] jonli URL README da (server #88 hal bo'lgach)
- [x] mustaqil xavfsizlik review (2026-12-20): kritik yo'q; 2 yuqori, 3 o'rta, 4 past topilma tuzatildi (decisions.md)
- [x] VERSION = 0.7.0, CHANGELOG, `git tag -a v0.7.0`

---

## R2 — Savdo (+5–6 hafta): to'lov, ombor, buyurtma, chek, qaytarish, kassa, hisobotlar · 0.8.0 → 1.0.0

> Tartib dasturchi tasdig'i bilan o'zgardi (2026-12-21, decisions.md): ombor jurnali buyurtmadan **oldin**
> (onlayn buyurtma qoldiqni bron qiladi), onlayn buyurtma va kassa sotuvi boshidan **bitta savdo jurnaliga**
> yoziladi, hisobotlar alohida Stage 14 bo'ldi. To'lov usullari (dasturchi 2026-12-21): **Click, Payme, Uzcard,
> Humo, Visa, Mastercard**; kassada naqd ham. To'lov superadmin sozlamasi bilan **o'chiq** holda quriladi va
> sandbox/soxta provayder bilan sinaladi; buyurtmachi yuristlari xulosasidan keyin yoqiladi (#31, #32, #36).

**R2 uchun umumiy xavfsizlik qoidalari (har stage da):**
- Pul summasi faqat serverda va bazada hisoblanadi (S14); brauzer faqat "nima va nechta" ni yuboradi.
- Pul, qoldiq, chek va qaytarish yozuvlari **faqat qo'shiladi** (append-only), o'zgartirish yo'q — tuzatish yangi yozuv bilan.
- Baza darajasidagi kafolatlar: qoldiq minusga tushmaydi, qaytarish to'langandan oshmaydi, bitta provayder tranzaksiyasi bir marta (`UNIQUE`) — kod xato qilsa ham baza ushlaydi.
- Har ijarachi ma'lumoti RLS bilan (S22, S23); har pul amali audit jurnaliga (S7).
- Tashqi so'rovlar (webhook) — imzo, IP ro'yxati, idempotentlik, tana hajmi chegarasi, rate limit.
- Karta ma'lumoti bizga umuman kelmaydi: to'lov provayder sahifasida (S15).

**R2 uchun umumiy qulaylik qoidalari:**
- Xaridor: ro'yxatsiz ko'radi, akkaunt faqat buyurtmada; 3 til; telefon birinchi (mobil); har xato "nima qilish kerak" bilan.
- Do'kon: kabinetda har yangi bo'lim — bo'sh holatda "qanday boshlash" ko'rsatmasi; tez ishlaydigan jadval va filtrlar; telefon va planshetda ishlaydi.
- Markaz: har do'kon uchun bitta joyda yoqish/o'chirish; ogohlantirishlar admin bosh sahifasida.

### Stage 8 — To'lov ulanishlari · 0.8.0 · 4 kun
**Maqsad:** do'kon o'z merchant kalitlari bilan Payme, Click va (Visa/Mastercard uchun) ATMOS ga ulanadi; kalitlar xavfsiz saqlanadi; webhooklar tekshiriladi. Hali buyurtma yo'q — sinov to'lovi bilan tekshiriladi.
- **A.** Kalit xazinasi (F31, S9–S12): `payment_credentials` (versiyalar, bittasi `active`, `pending → active → retired/revoked`), `payment_credential_events` (faqat qo'shiladi), envelope shifrlash (AES-256-GCM, master kalit `.env` da, `master_key_id` bilan almashtiriladi). Kalit brauzerga qaytmaydi (faqat barmoq izi). O'zgartirish 2FA qayta tasdig'i bilan.
- **B.** Provayder adapteri + **Payme Merchant API** (JSON-RPC: CheckPerformTransaction, CreateTransaction, PerformTransaction, CancelTransaction, CheckTransaction, GetStatement; summa tiyinda; 12 soatlik timeout) — Uzcard, Humo.
- **C.** **Click SHOP API** (Prepare/Complete, `sign_string` MD5) — Uzcard, Humo (va do'kon Click shartnomasida bo'lsa Visa/Mastercard).
- **D.** **ATMOS** adapteri — Visa, Mastercard (bitta to'lov oynasi; ASSUMPTION #89: qaysi provayder Visa/MC uchun — do'kon tanlaydi). Hujjat/sandbox olinmaguncha soxta provayder bilan.
- **E.** `payments` jadvali va holat mashinasi (`created → pending → paid / cancelled / refunded`), webhook: imzo tranzaksiya kaliti bilan, provayder ID `UNIQUE`, IP ro'yxati (`PAYME_ALLOWED_IPS` va h.k.), idempotentlik; superadmin do'kon bo'yicha to'lovni yoqadi/o'chiradi; kunlik solishtirish (reconciliation) skripti.
- **Qulaylik:** kabinetda "To'lovlar" ustasi: provayder → kalit → "Sinab ko'rish" → faollashtirish; holat belgisi (ulangan / sinovda / xato / o'chiq); qaysi kartalar qabul qilinishi ko'rinadi.

**Tayyor deb hisoblanadi:**
- [x] kalit shifrlangan, logda va brauzerda yo'q (test bilan); bekor qilingan kalit webhooki rad etiladi (test)
- [x] Payme va Click protokol testlari (imzo, xato kodlari, takroriy webhook, noto'g'ri summa)
- [x] VERSION = 0.8.0, CHANGELOG, `git tag -a v0.8.0`

**Natija (2026-12-21):** kabinet va admin "To'lovlar", Payme/Click webhooklari, ATMOS adapteri (so'rash orqali), `payments:reconcile`. Haqiqiy sandbox hali yo'q (#89): protokollar soxta provayder testlari va lokal so'rovlar bilan tekshirildi.

### Stage 9 — Ombor jurnali va tovar variantlari · 0.9.0 · 3 kun
**Maqsad:** har tovar/variant qoldig'i aniq; har o'zgarish jurnalda; onlayn buyurtma va kassa shunga tayanadi (F40).
- **A.** Variantlar: o'lcham, rang, SKU, shtrix-kod; variant o'z narxiga ega bo'lishi mumkin. Variantsiz tovar = bitta "asosiy" variant.
- **B.** `stock_movements` (faqat qo'shiladi): kirim (partiya: raqam, sana, tannarx), sotuv, bron, bron bekor, qaytarish, tuzatish (sabab bilan); qoldiq = harakatlar yig'indisi (`stock_levels` trigger bilan), **minusga tushmaydi** (CHECK).
- **C.** Reviziya (sverka): sanalgan son → farq tuzatish harakati sifatida.
- **D.** Kabinet "Ombor": qoldiqlar, kam qolganlar, kirim formasi (telefon kamerasi bilan shtrix-kod), harakatlar tarixi.
- **Xavfsizlik:** tannarxni faqat ruxsati bor ko'radi (F41: kassir ko'rmaydi); saytda faqat "bor / kam qoldi / yo'q".

**Tayyor:** [x] qoldiq minusga tushmasligi va parallel sotuv testlari · [x] VERSION = 0.9.0, CHANGELOG, tag

**Natija (2026-12-21):** variantlar, ombor jurnali, kabinet "Ombor" (kamera skaneri bilan), saytga faqat "bor / kam / yo'q". Tannarxni kim ko'rishi — #90 (Stage 13 rollarigacha do'kon egasi).

### Stage 10 — Mijoz, savat, buyurtma va savdo jurnali · 0.10.0 · 4 kun
**Maqsad:** xaridor saytda buyurtma beradi va to'laydi (yoki olib ketishda to'laydi); har sotuv bitta jurnalga tushadi (F23, F26, F32).
- **A.** Mijoz akkaunti (F32, #37): telefon + bir martalik kod (SMS adapteri: dev — logga, prod — provayder; kod xeshlanadi, 5 daqiqa, 5 urinish; telefon/IP/umumiy limit — SMS-pumping himoyasi); `__Host-site_session`; ism va rozilik.
- **B.** Savat (bir do'kon — bir buyurtma), promokod (F27), narx serverda qayta hisoblanadi.
- **C.** Buyurtma: qoldiq bron qilinadi (15 daqiqa to'lanmasa bo'shaydi), to'lov provayderga yo'naltiriladi; holatlar: yangi → to'langan → tayyor → olib ketildi / bekor; olib ketish kodi (6 raqam + QR, faqat egasiga).
- **D.** Yagona savdo jurnali `sales` + `sale_items`: onlayn buyurtma (va Stage 13 da kassa) shu yerga yoziladi; buyurtma holati xaridorga saytda va botda.
- **E.** Kabinet "Buyurtmalar": yangilari ovoz bilan, holatni bir bosishda o'zgartirish; markaz yetkazib berishni do'kon bo'yicha yoqadi (sukut: o'chiq).
- **Xavfsizlik:** buyurtma havolasi taxmin qilib bo'lmaydigan ID; boshqa mijoz buyurtmasi ko'rinmaydi (RLS); to'lov faqat Stage 8 webhooki orqali "to'langan" bo'ladi (brauzerdagi "muvaffaqiyatli" sahifasi emas).

**Holatlar (amalda):** to'lov kutilmoqda → yangi (to'langan yoki "olishda to'lash") → tayyor → topshirildi / bekor. Yetkazib berish faqat onlayn to'lov bilan; olishda to'lash buyurtmasi 72 soat saqlanadi (#91). Botdagi holat xabarlari keyinga qoldi (#91), sayt sahifasi tayyor.

**Tayyor:** [x] mijoz izolyatsiyasi va narx soxtalashtirish testlari · [x] bron muddati testi · [x] VERSION = 0.10.0, CHANGELOG, tag

### Stage 11 — Avtomatik fiskal chek · 0.11.0 · 2 kun
- **A.** Tovar MXIK, qadoq kodi (package code) va QQS stavkasi — chek uchun majburiy; yo'q bo'lsa tovar onlayn sotilmaydi (kabinetda ogohlantirish) (F21, F30).
- **B.** Payme: chek `detail` (CheckPerformTransaction javobida) — chekni Payme chiqaradi; Click: `ofd_data/submit_items` — to'lovdan keyin.
- **C.** `fiscal_receipts` + outbox: worker qayta urinadi (eksponensial kutish), idempotent; chek havolasi/QR xaridorga va jurnalga.
- **D.** Chek chiqmasa admin va do'konga ogohlantirish; kunlik "cheksiz to'lovlar" ro'yxati.

**Amalda:** ATMOS (karta oynasi) cheki formati tasdiqlanmagan — bunday to'lovlar "do'kon kassasida chiqarilsin" ro'yxatiga tushadi (#92); Click maydon nomlari sandboxda tekshiriladi (#92).

**Tayyor:** [x] chek ma'lumoti testlari (summa = to'lov) · [x] VERSION = 0.11.0, CHANGELOG, tag

### Stage 12 — Qaytarish va reyting · 0.12.0 · 3 kun
- **A.** Qaytarish qoidalari: markaz minimumi + do'kon kengaytmasi (kamaytira olmaydi) (F24).
- **B.** Qaytarish so'rovi (sabab, tavsif, rasm), do'kon ko'rib chiqadi; pul provayder orqali (Payme: CancelTransaction / kabinet; Click: reversal) yoki naqd; qoldiq qaytadi; qaytarish summasi to'langandan oshmaydi (baza).
- **C.** Reyting va sharh faqat olib ketilgan buyurtma egasidan (F25); moderatsiya; do'kon javobi.

**Tayyor:** [x] ortiqcha qaytarish va begona buyurtmaga sharh testlari · [x] VERSION = 0.12.0, CHANGELOG, tag

### Stage 13 — Kassa (POS), do'kon xodimlari va KPI · 0.13.0 · 4 kun
- **A.** Do'kon xodimlari va rollari (F44): sotuvchi, kassir, omborchi, menejer + o'z rollari; ruxsatlar (sotish, chegirma chegarasi, qaytarish, tannarx ko'rish).
- **B.** Kassa (F41, v4 dizayn): sotuvchi PIN bilan, skaner/qidiruv, chek; to'lov usuli: **naqd, Uzcard, Humo, Visa, Mastercard** (terminal), Click/Payme QR; "To'landi" = sotuv + ombordan ayirish + KPI bitta tranzaksiyada, takroriy bosishdan himoya (idempotentlik kaliti).
- **C.** Mijozni aniqlash: telefon, bot QR (F43); qaytarish/almashtirish kassada.
- **D.** Oylik turlari va KPI (F42): sotuvchi foizi chegirmadan keyingi summadan; oy hisoboti.
- **Xavfsizlik:** PIN xeshlanadi va urinishlar cheklanadi; kassir tannarx va foizni ko'rmaydi; chegirma chegarasi serverda.

**Amalda:** xodimlarning veb logini yo'q — kassa egasining kabinetida, har sotuv va qaytarish xodim PIN i bilan (#94); mijoz kassada aniqlanmaydi (S18: yozilgan telefon bog'lanmaydi); bot QR yoki SMS kod bilan rozilik — #94, keyin; rollarning tannarx/kirim/reviziya ruxsatlari saqlanadi, xodim logini bilan kuchga kiradi (#94).

**Tayyor:** [x] ikki marta "To'landi" va oxirgi donani ikki kassa testlari · [x] VERSION = 0.13.0, CHANGELOG, tag

### Stage 14 — Hisobotlar, mijozlar bazasi va markaz nazorati · 1.0.0 (R2) · 3 kun
- **A.** Do'kon savdo jurnali: vaqt, tovar, summa, to'lov usuli, promokod, kanal (sayt/kassa), qaytarish; CSV/Excel (F26).
- **B.** Do'kon mijozlar bazasi (F33, S30): faqat o'z mijozlari; eksport ruxsat bilan, audit ga yoziladi.
- **C.** Markaz: barcha do'konlar savdosi, to'lov usullari ulushi, qaytarishlar ulushi, reyting.
- **D.** To'lov va auth kodi mustaqil review (S18), topilganlarni yopish; R2 README va skrinshotlar; 1.0.0 relizi, main ga merge.
- **Xavfsizlik:** CSV/Excel formula injeksiyasidan himoya (`=`, `+`, `-`, `@` bilan boshlangan katak); eksportda minimal maydonlar.

**Amalda:** eksport CSV (UTF-8 + BOM, Excel ochadi); S18 review: 0 kritik, 0 yuqori, 1 o'rta, 5 past — hammasi tuzatildi (decisions.md). R2 skrinshotlari 1.0.1 da README ga qo'shildi (qaytarishlar sahifasi lokal namunada bo'sh — keyin).

**Tayyor:** [x] do'kon izolyatsiyasi va eksport ruxsati testlari · [x] S18 review topilmalari yopildi · [x] VERSION = 1.0.0, CHANGELOG, tag · [x] R2 skrinshotlari (1.0.1)

**Har R2 stage uchun Definition of Done:** sandbox yoki soxta provayder bilan tekshirildi; to'lov, ruxsat va izolyatsiya testlari bor; ARCHITECTURE 5.2 dagi shu stage bandlari belgilandi; VERSION, CHANGELOG, `git tag`; commit + push.

## Faza 5 — Ship: serverga chiqarish (reja, dasturchi 2026-12-22) · 1.0.x

**Maqsad:** portal internetda ishlaydi, jonli havola README da, har reliz va orqaga qaytarish `docs/DEPLOY.md` bo'yicha takrorlanadi. Kod va deploy fayllari (`infra/prod`, `web/Dockerfile`, Caddy, zaxira, tiklash mashqi) Stage 7 C da lokal sinovdan o'tgan; bu fazada ular **haqiqiy serverda** ishlatiladi.

**Qoida:** serverga deploy faqat dasturchi alohida aytganda (2026-12-16 qarori kuchda). Bu bo'lim — reja; har qadam boshlanishidan oldin dasturchi tasdiqlaydi.

**Bog'liqliklar:** #88 (server qayerda, domen), #36 (shaxsiy ma'lumot joyi — yuristlar), #10 (server va domen kimning nomida, byudjet), #37 (SMS provayderi), #80 (bot), #89 va #92 (to'lov va chek sandboxi), #95 (server tafsilotlari). Server: dasturchining Hostinger VPS i (2026-12-23). PR #11 (1.0.2) main da; PR #8 (7 ta eski topilma, bittasi P1) deploydan oldin main ga tushishi kerak.

- **5A. Tayyorgarlik, serversiz (~1 kun).**
  1. ✅ PR #11 merge (1.0.2, 2026-12-23). Qoldi: PR #8 — deploy qilinadigan versiyada ma'lum xatolar qolmasin.
  2. Build ogohlantirishi: `media.ts` dagi `path.resolve(process.env.MEDIA_ROOT)` Turbopack ga butun loyihani kuzatishga majbur qiladi — hujjatdagi yechimni topib tuzatish (TODOS).
  3. `docs/DEPLOY.md` ga yuklama himoyasi bo'limi (Caddy rate limit yoki bot/DoS uchun provayder firewall, `/media` kesh) — TODOS dagi band.
  4. `scripts/smoke.sh` ga qolgan R2 yo'llari: `/uz/cart`, `/uz/login`, Click webhook (Payme webhook va CSV eksport 1.0.2 da qo'shilgan).
  5. "Birinchi kun" ro'yxati: qaysi env majburiy, qaysi biri bo'sh qolsa nima o'chadi (SMS, bot, to'lov) — DEPLOY.md boshida bitta jadval.
  6. Demo ma'lumot skripti (`npm run demo:seed`, tools image da ishlaydi): do'konlar, tovarlar va rasmlar, aksiyalar, kassa sotuvlari — hozir faqat `demo:map` bor. Haqiqiy odam ma'lumoti yo'q; ikki marta ishga tushsa ham dublikat qilmaydi.
- **5B. Demo server — faqat namunaviy ma'lumot bilan (~1 kun, dasturchining Hostinger VPS ida).**
  1. Hostinger VPS: talab — kamida 2 vCPU, 4 GB, 40+ GB SSD, Ubuntu 24.04, faqat mall portal uchun (#95 da tasdiqlanadi); domen yoki subdomen; DNS (DEPLOY.md "Server tayyorlash").
  2. DEPLOY.md bo'yicha noldan ishga tushirish — hujjat haqiqatda ishlashini birinchi marta tekshiradi; topilgan har xato DEPLOY.md ga tuzatiladi.
  3. `demo:map` va `demo:seed` (5A.6) bilan namunaviy markaz; haqiqiy shaxsiy ma'lumot yo'q.
  4. Xavfsiz demo sozlamalari: to'lovlar o'chiq (markaz tugmasi), `SMS_PROVIDER=log` + `SMS_DEV_LOG=1` (kod faqat server logida), Caddy da `X-Robots-Tag: noindex` (demo qidiruvga chiqmasin), admin hostiga IP ro'yxati (ixtiyoriy).
  5. Deploydan keyingi tekshiruv (DEPLOY.md) + `scripts/smoke.sh` `PROXY=1` bilan; `/health` UptimeRobot ga.
  6. Rollback mashqi: oldingi teg bilan `TAG` ni qaytarish, `/health` dagi versiya o'zgarganini ko'rish; tiklash mashqi `restore-check: ok`.
- **5C. Production — buyurtmachi serveri (#88, #36, #10 hal bo'lgach).**
  1. Server va domen buyurtmachi nomida (TZ 6: kod, domen, baza buyurtmachiniki); kirish kalitlari dasturchida emas, buyurtmachida ham nusxada.
  2. Toza o'rnatish (demo serverdan ma'lumot ko'chirilmaydi), yangi sirlar (`openssl rand`), zaxira kaliti buyurtmachi seyfida.
  3. Serverdan tashqariga zaxira (`rclone`, boshqa joy), birinchi tiklash mashqi.
  4. Mustaqil review: server sozlamalari va `infra/prod` (S17, S25, S27 — firewall, portlar, sirlar, zaxira) — yangi sessiya yoki boshqa vosita.
  5. Haqiqiy SMS (#37), bot tokeni (#80), keyin do'konma-do'kon to'lovlar (#89, #92 sandbox tekshiruvidan keyin).
- **5D. Birinchi hafta kuzatuv.** Har kuni `backup: ok` va `/health`; disk; `payments` cron logi; buyurtmachi va 2–3 do'kon bilan demo; topilganlar 1.0.x patch relizlari bilan (har biri DEPLOY.md "Har reliz" bo'yicha).

**Tayyor deb hisoblanadi:**
- [ ] jonli URL README da (`/health` → `{"status":"ok","version":...,"db":"ok"}`)
- [ ] DEPLOY.md bo'yicha boshqa odam (yoki toza server) noldan ko'tara oldi; topilgan xatolar hujjatga tuzatildi
- [ ] rollback mashqi bajarildi (versiya qaytdi, `/health` ko'rsatdi) va `restore-check: ok`
- [ ] `scripts/smoke.sh` `PROXY=1` serverda o'tdi; DEPLOY.md dagi har "Tekshiruv" bandi o'tdi
- [ ] server sozlamalari mustaqil review dan o'tdi (topilmalar decisions.md da)

---

## R3 — Desktop ilova, offline, mijoz kartasi (taklif, dasturchi 2026-12-14; Stage 16 — 2026-12-21) · 1.1.0 → 1.2.0

### Stage 15 — Xodimlar uchun desktop ilova · 1.1.0 · 4–5 kun
**Maqsad:** kabinet va admin panel kompyuterga o'rnatiladi, ma'lumot va rasmlar lokal turadi, internet uzilsa ham ishlaydi (F46).
- **A.** Ilova qobig'i (taklif: Tauri 2, #59), o'rnatuvchi, avtomatik yangilanish; kirish o'sha login-parol va 2FA bilan.
- **B.** Lokal kesh: tovarlar va rasmlar nusxalari diskda; birinchi sinxron to'liq, keyin faqat o'zgarganlar (o'zgarish versiyasi bo'yicha).
- **C.** Offline navbat: internet yo'qligida qilingan amallar navbatga yoziladi, ulanganda yuboriladi; ziddiyat qoidasi #62.
- **D.** Kassa (F41) offline rejimi — #62 javobidan keyin.

**Tayyor deb hisoblanadi:**
- [ ] internet o'chirilganda tovarlar va rasmlar ochiladi; ulanganda navbat yuboriladi (test bilan)
- [ ] ikkinchi ochilishda rasm tarmoqdan qayta yuklanmaydi (o'lchov bilan)
- [ ] VERSION = 1.1.0, CHANGELOG, `git tag -a v1.1.0`

### Stage 16 — Mijoz kartasi va xaridlar tarixi · 1.2.0 · taklif
> Taklif (2026-12-21): #55 (sovg'a/mijoz kartasi qoidalari) va #94 (kassada mijoz roziligi) javobini kutadi.

**Maqsad:** xaridor sovg'a yoki mijoz kartasidan foydalanadi va o'z xaridlari tarixini botda va profilda ko'radi (F45, F43).
- **A.** Sovg'a/mijoz kartasi (F45, #55): markaz chiqaradi, karta (raqam yoki QR) mijoz akkauntiga bog'lanadi va kassada mijozni aniqlaydi; pul balansi bo'lsa (#55 javobiga qarab) — faqat qo'shiladigan harakatlar jurnali, balans minusga tushmaydi (baza).
- **B.** Xaridlar tarixi (F43): saytdagi profilda va botda o'z buyurtmalari va kassa xaridlari; kassa xaridi mijozga faqat uning roziligi bilan (bot QR yoki SMS kod, #94) bog'lanadi.

**Tayyor deb hisoblanadi:**
- [ ] begona yoki bekor qilingan karta ishlatilmaydi; balans bo'lsa minusga tushmaydi (test bilan)
- [ ] mijoz faqat o'z xaridlarini ko'radi; roziliksiz kassa xaridi bog'lanmaydi (test bilan)
- [ ] VERSION = 1.2.0, CHANGELOG, `git tag -a v1.2.0`

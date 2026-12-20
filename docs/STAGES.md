# Rivojlanish bosqichlari (Stages)

> Faza 3 da tuziladi. Har bosqich 1–3 kunlik ish. Har bosqich oxirida: VERSION + CHANGELOG + `docs_check.py` + git tag.

**Tuzilma:** Reliz (R1, R2) → Stage (1–3 kunlik bosqich, o'z versiyasi bilan) → A/B/C/D qadamlar
(har qadam — bitta kichik, ishlaydigan commit yoki commitlar to'plami).
Talab qaysi F-raqamdan kelgani qavsda (`docs/PRD.md` v0.4).

> **Holat:** reja (draft). Stack tafsilotlari `docs/ARCHITECTURE.md` tugagach aniqlashtiriladi.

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
- **B.** Do'kon katalogi yangi v3 dizaynda (#52): ish rejimi tokenlari va sidebar (admin, kabinet); tovar, **katta rasmlar** (2K/4K asl nusxa + avtomatik o'lchamlar, sifat belgisi, F38), **rasm tasmasida sudrab saralash** (F39), narx, chegirma narxi, MXIK kod, mavjudlik; moderatsiya navbati (F8, F9, F21). Variantlar (o'lcham/rang) va qoldiq soni — Stage 12 ombor jurnali bilan.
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
- [x] kiosk qobig'i (B3): Ubuntu 24.04 + cage + Chromium kiosk + systemd, `infra/kiosk`; shellcheck toza, toza `ubuntu:24.04` konteynerida o'rnatish va `systemd-analyze verify` o'tdi. Haqiqiy qurilmadagi tekshiruv ro'yxati `infra/kiosk/README.md` da (qurilma hali yo'q)
- [x] mustaqil xavfsizlik review (2026-12-20): kritik/yuqori yo'q; 2 o'rta va 5 past topilma tuzatildi (decisions.md)
- [ ] VERSION = 0.5.0, CHANGELOG, `git tag -a v0.5.0`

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

## R2 — Savdo (+4–5 hafta): to'lov, buyurtma, qaytarish, ombor va kassa, savdo jurnali · 0.8.0 → 1.0.0

> To'lov superadmin sozlamasi bilan o'chiq holda quriladi va sandbox da tekshiriladi;
> buyurtmachi yuristlari xulosasidan keyin yoqiladi. Ochiq savollar: #31, #32.

### Stage 8 — Do'kon to'lov ulanishlari · 0.8.0 · 3 kun
- **A.** Do'kon to'lov sozlamalari: provayder, merchant ID, virtual kassa ID; kalit hayot sikli — versiyalar, almashtirish, bekor qilish, tarix, 2FA qayta tasdig'i (F22, F31; ARCHITECTURE 5.1, checklist S9–S12).
- **B.** Provayder adapteri + Payme Merchant API (sandbox) (F22).
- **C.** Click Shop API (sandbox) (F22).
- **D.** Webhook imzosini do'kon kaliti bilan tekshirish, summani serverda hisoblash; superadmin to'lovni yoqish/o'chirish.

### Stage 9 — Mijoz akkaunti, savat va buyurtma · 0.9.0 · 3 kun
- **A.** Mijoz ro'yxati va kirishi faqat saytda (telefon tasdig'i, #37; rate limiting); savat: bir do'kon — bir buyurtma; promokod qo'llash (F32, F23, F27).
- **B.** Buyurtma holatlari: superadmin belgilagan jarayon bosqichlari (F23).
- **C.** Do'kondan olib ketish oqimi: tayyor xabari, olib ketish kodi (F23).
- **D.** Yetkazib berish: quriladi, o'chiq; superadmin har do'konga yoqadi (F23).

### Stage 10 — Avtomatik fiskal chek · 0.10.0 · 2 kun
- **A.** Tovar MXIK va soliq stavkasi tekshiruvi (F21, F30).
- **B.** Chek ma'lumotini provayderga yuborish (masalan, Click `ofd_data`), qayta urinish (F30).
- **C.** Chek havolasini xaridorga va savdo jurnaliga yozish (F30).
- **D.** Xatolar monitoringi va admin ogohlantirishi.

### Stage 11 — Qaytarish va reyting · 0.11.0 · 3 kun
- **A.** Qaytarish qoidalari: markaz minimal qoidasi + do'kon qo'shimchalari (F24).
- **B.** Qaytarish so'rovi (sabab, tavsif, rasm), do'kon ko'rib chiqishi, pulni do'kon hisobidan qaytarish (F24).
- **C.** Reyting va sharh faqat xarid qilgan xaridordan (F25).
- **D.** Sharh moderatsiyasi va do'kon javobi (F25).

### Stage 12 — Ombor jurnali, kassa (POS), xodimlar va KPI · 0.12.0 · 4 kun
- **A.** Tovar variantlari (o'lcham, rang, SKU, shtrix-kod); kirim: partiya (raqam, sana, tannarx) yoki donalab seriya; o'chirilmaydigan harakatlar jurnali, qoldiq minusga tushmaydi (F40).
- **B.** Kassa: sotuvchi/PIN, skaner, chegirma chegarasi, "To'landi" = sotuv + ombordan ayirish + KPI bitta tranzaksiyada, takroriy bosishdan himoya; qaytarish/almashtirish (F41, F24).
- **C.** Mijozni aniqlash: bot QR, telefon, gift karta; xarid rasmi bilan mijoz botida (F43, F45); reviziya (sverka) (F40).
- **D.** Do'kon xodimlari va rollari (RBAC), oylik turlari, KPI, plan bonusi, hisobot va Excel (F42, F44).

### Stage 13 — Savdo jurnali, mijozlar bazasi va markaz nazorati · 1.0.0 (R2) · 3 kun
- **A.** Do'kon savdo jurnali: vaqt, tovar, summa, to'lov usuli, promokod, kanal, qaytarish; CSV/Excel (F26).
- **B.** Do'kon mijozlar bazasi: faqat o'z mijozlari va xaridlari; eksport ruxsat bilan; aksiya xabarlari hamma obunachilarga (F33; S30).
- **C.** Markaz: barcha do'konlar savdosi, qaytarishlar ulushi, reyting; to'lov va auth kodini mustaqil review, topilganlarni yopish (F26; S18).
- **D.** Test xaridlar, yuristlar xulosasidan keyin production da yoqish.

**Har R2 stage uchun Definition of Done:** sandbox da tekshirildi; to'lov va ruxsat testlari bor; ARCHITECTURE 5.2 dagi shu stage bandlari belgilandi;
VERSION, CHANGELOG, `git tag`.

## R3 — Desktop ilova va offline (taklif, dasturchi 2026-12-14) · 1.1.0

### Stage 14 — Xodimlar uchun desktop ilova · 1.1.0 · 4–5 kun
**Maqsad:** kabinet va admin panel kompyuterga o'rnatiladi, ma'lumot va rasmlar lokal turadi, internet uzilsa ham ishlaydi (F46).
- **A.** Ilova qobig'i (taklif: Tauri 2, #59), o'rnatuvchi, avtomatik yangilanish; kirish o'sha login-parol va 2FA bilan.
- **B.** Lokal kesh: tovarlar va rasmlar nusxalari diskda; birinchi sinxron to'liq, keyin faqat o'zgarganlar (o'zgarish versiyasi bo'yicha).
- **C.** Offline navbat: internet yo'qligida qilingan amallar navbatga yoziladi, ulanganda yuboriladi; ziddiyat qoidasi #62.
- **D.** Kassa (F41) offline rejimi — #62 javobidan keyin.

**Tayyor deb hisoblanadi:**
- [ ] internet o'chirilganda tovarlar va rasmlar ochiladi; ulanganda navbat yuboriladi (test bilan)
- [ ] ikkinchi ochilishda rasm tarmoqdan qayta yuklanmaydi (o'lchov bilan)
- [ ] VERSION = 1.1.0, CHANGELOG, `git tag -a v1.1.0`

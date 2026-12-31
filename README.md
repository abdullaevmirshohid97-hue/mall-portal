<h1 align="center">POYTAXT Digital Mall</h1>

<p align="center">
  «Poytaxt» savdo majmuasi (Toshkent) uchun raqamli portal: xaridorlarga sayt, markaz xodimlariga superadmin paneli, do'konlarga kabinet.<br>
  <sub>Versiya 1.5.0 · web · Next.js 16, PostgreSQL 16, Prisma 7, Better Auth</sub>
</p>

<p align="center"><a href="#2-qism-dasturchilar-uchun">Dasturchilar uchun</a> · <a href="https://mall.karopka.uz">Live demo</a> (sinov)</p>

---

# 1-qism: mahsulot

## Muammo

Savdo majmuasiga kelgan odam kerakli do'kon qaysi qavatda ekanini bilmaydi va qidirib vaqt yo'qotadi. Majmuada aksiyalarni e'lon qiladigan raqamli vitrina yo'q, ijarachilar o'z ma'lumotlarini o'zlari yangilay olmaydi, ma'muriyat esa qaysi do'kon va aksiya qiziqish uyg'otayotganini bilmaydi.

Portal buni uch qismda hal qiladi: xaridor uchun sayt (do'konlar, xarita, aksiyalar), markaz uchun superadmin paneli va har do'kon uchun kabinet. Hozir (1.0.x) R1 va R2 kod sifatida tayyor; qolgani — server (#88), ochiq savollar va R3. Quyidagi "Hozirgi holat" bo'limiga qarang.

## Hozirgi holat (1.5.0, 2026-12-27)

**Jonli sinov portali:** https://mall.karopka.uz (faqat namunaviy ma'lumot, qidiruv tizimlariga yopiq; Lola dizayni u yerga 1.5.0 joylangandan keyin chiqadi).

### Hozirgacha qilingan ishlar

| Versiya | Sana | Nima qo'shildi |
|---|---|---|
| 0.1.0 | 2026-12-14 | Poydevor: uchta kirish nuqtasi (sayt, admin, kabinet), uch til (uz, cy, ru), PostgreSQL RLS, xodimlar faqat taklif + 2FA bilan kiradi, audit jurnali (xesh zanjiri) |
| 0.2.0 | 2026-12-14 | Do'konlar, kategoriyalar, tovar katalogi va katta rasmlar, markaz tekshiruvi (moderatsiya), do'kon ruxsatlari, ochiq do'kon sahifalari va qidiruv |
| 0.3.0 | 2026-12-15 | Xarita muharriri, sayt xaritasi, do'kongacha marshrut, telefon uchun QR, do'kon ichki rasmlari |
| 0.4.0 | 2026-12-20 | Rollar konstruktori, takliflar, aksiyalar, promokodlar, QR nuqtalar |
| 0.5.0 | 2026-12-20 | Raqamli ekranlar va kiosk: pleylistlar, qurilmani ulash va bloklash, offline kesh, statistika; kiosk qobig'i (Ubuntu 24.04 + cage + Chromium, systemd, watchdog) |
| 0.6.0 | 2026-12-20 | Telegram bot (`bot/`): do'kon qidiruvi, aksiyalar, QR, ijarachi uchun "Mening do'konim"; kabinetdan bir martalik havola bilan bog'lash |
| 0.7.0 | 2026-12-20 | Analitika (manbalar, do'konlar, qidiruvlar), audit jurnali sahifasi, SEO (robots, sitemap, JSON-LD) va markaz kanallari, production stack (Docker, Caddy, shifrlangan zaxira) — lokal sinovdan o'tgan |
| 0.8.0 | 2026-12-21 | R2 boshlandi — to'lov ulanishlari: do'kon o'z Payme, Click (Uzcard, Humo) va ATMOS (Visa, Mastercard) hisobini ulaydi; kalitlar shifrlangan, o'zgartirish 2FA bilan, 1 000 so'mlik sinov to'lovi, webhooklar va solishtirish skripti |
| 0.9.0 | 2026-12-21 | Ombor: tovar variantlari (o'lcham, rang, SKU, shtrix-kod), kirim / reviziya / tuzatish jurnali, kamera bilan skanerlash; qoldiq minusga tushmaydi, saytda faqat "bor / kam / yo'q" |
| 0.10.0 | 2026-12-21 | Xarid: telefon + SMS kod bilan kirish, savat (bitta do'kon), promokod, buyurtma (olib ketish yoki yetkazib berish; onlayn yoki olishda to'lash), mahsulot bron qilinadi, olish kodi + QR, kabinetda "Buyurtmalar" (ovozli xabar), yagona savdo jurnali |
| 0.11.0 | 2026-12-21 | Fiskal chek: tovarda MXIK, qadoq kodi, QQS; Payme chekni o'zi chiqaradi, Click cheki navbat orqali qayta urinish bilan yuboriladi; chek havolasi xaridorga, chiqmagan cheklar markaz va do'konga ko'rinadi |
| 0.12.0 | 2026-12-21 | Qaytarish va reyting: markaz minimal qoidasi + do'kon uzaytiradi; xaridor so'rovi (sabab, tavsif, rasm), do'kon qabul qiladi — naqd yoki butun onlayn buyurtma provayder orqali; summa to'langandan oshmaydi (baza tekshiradi); faqat olib ketgan xaridor baho qo'yadi, matn moderatsiyadan o'tadi, do'kon javob yozadi |
| 0.13.0 | 2026-12-21 | Kassa va xodimlar: skaner/qidiruv, savat, chegirma (rol chegarasi), to'lov usuli (naqd, Uzcard, Humo, Visa, Mastercard, Click/Payme QR), sotuvchi PIN i bilan "To'landi" — ikki marta bosish bitta sotuv; chek raqami bo'yicha qaytarish; rollar, xodimlar, oylik (oklad, KPI, reja bonusi) hisoboti |
| 1.0.0 | 2026-12-21 | **R2 tugadi.** Savdo jurnali (sayt + kassa, davr va kanal, CSV), do'konning o'z mijozlari bazasi (eksport markaz ruxsati bilan, audit), markaz uchun barcha do'konlar savdo hisoboti; to'lov va auth kodining mustaqil xavfsizlik tekshiruvi — topilganlarning hammasi tuzatildi |
| 1.0.2 | 2026-12-21 | To'rt yo'nalishli tekshiruv: savatda promokod kaliti va o'lcham chegarasi, Click bilan to'langan buyurtmani qaytarish, osilib qolgan Click to'lovlari yopiladi, baza himoyalari (begona mijoz, summa, kalit), ruxsat kalitlariga 2FA, hujjatlar kod bilan moslandi, `stay-on-plan` skill |
| 1.0.3 | 2026-12-23 | Avvalgi 7 ta review topilmasi yopildi: analitika jadvali kuniga ko'pi bilan 20 000 yangi qator ochadi (P1), promokod kaliti, ekran cookie si, bot webhook tana chegarasi; build ogohlantirishi yo'qoldi |
| 1.0.4 | 2026-12-23 | Sinov serveriga tayyor: Eskiz.uz SMS, boshqa loyihalar bor VPS da ishlash, namunaviy ma'lumot skripti, `noindex`, to'liqroq smoke test |
| 1.1.0 | 2026-12-24 | Xaridor o'z xaridlari va ma'lumotiga ega: "Xaridlarim" (sayt va bot), kassada bir martalik mijoz kodi, ma'lumotni o'chirish; admin rollari 2FA kodi bilan; SMS limitlari superadmin sozlamasida |
| 1.2.0 | 2026-12-24 | Kategoriya bo'yicha KPI foizi, oylik hisoboti Excel va PDF da, aksiyada qavat va "Yo'lni ko'rsatish" (sayt va bot), 30 kun yangilanmagan kontentga eslatma |
| 1.3.0 | 2026-12-24 | Buyurtmaning qo'shimcha bosqichlari (superadmin har do'kon uchun tanlaydi), donalab seriya raqamlari: kirim, kassa, qaytarish va bir donaning butun yo'li |
| 1.4.0 | 2026-12-24 | Aksiya xabarlari: xaridor o'zi obuna bo'ladi va bir bosishda chiqadi, do'kon matnini markaz tasdiqlaydi, SMS yoki bot orqali, do'konga oylik SMS soni superadmin sozlamasida |
| 1.4.1 | 2026-12-24 | 1.1.0–1.4.0 ning mustaqil xavfsizlik tekshiruvi: kritik yo'q, 1 yuqori, 3 o'rta, 9 past — tuzatildi va test bilan |
| 1.4.2 | 2026-12-27 | Jonli sinov serveri, bitta buyruqli joylash skripti (`deploy.sh`): zaxira, migratsiya, tekshiruv, avtomatik orqaga qaytish |
| 1.4.4 | 2026-12-27 | Joylash skripti eski versiyalar va yig'ish keshini o'zi tozalaydi, noto'g'ri qo'yilgan tegni darhol rad etadi |
| 1.5.0 | 2026-12-27 | Yangi dizayn v8 «Lola»: sayt, kiosk, kabinet va admin bitta uslubda — lavanda fon, oq kartalar, binafsha asosiy tugma, aksiyalar to'q sariq, Nunito shrifti |
| 1.0.1 | 2026-12-21 | R2 skrinshotlari README da; tanlangan tugma va filtr matni ko'rinmay qolgan xato tuzatildi; jurnal va mijozlar jadvalida ustunlar orasi ochildi |

Testlar (1.5.0): web unit 363, baza (RLS va funksiyalar) 269, bot 16, hook testlari 36, deploydan keyingi `scripts/smoke.sh` — hammasi o'tadi; CI har push da `web` va `bot` ishlarini tekshiradi. Sinov serveriga joylash va orqaga qaytarish: [docs/DEPLOY.md](docs/DEPLOY.md).

### Talablar bajarilishi (PRD)

| Holat | Talablar |
|---|---|
| Tayyor (R1) | F1–F12, F14, F15, F15a, F18, F19, F27–F29, F32, F34, F35, F38, F39, F47–F51 |
| Tayyor (R2, 0.8.0–1.4.0) | F20–F26, F30, F31, F33, F36, F40–F44 (katalog, to'lov ulanishlari, qaytarish, reyting, savdo jurnali va hisobotlar, fiskal chek, kalit hayot sikli, kassa, do'kon xodimlari) |
| Qisman | F7/F8 — botda ijarachi R1 da faqat o'qiydi, yozish kabinetda (#86); F37 — dizayn tizimi qo'llangan, v4 tasdiq kutmoqda |
| Keyingi (R3, taklif) | F45 gift/mijoz kartasi va F43 xaridlar tarixi — Stage 16 taklifi (#55, #94); F46 desktop ilova — Stage 15 |
| Keyinroq | F13 CSV import (Should), F16 Mini App va tadbirlar (Could) |

Batafsil: [docs/PRD.md](docs/PRD.md), bosqichlar: [docs/STAGES.md](docs/STAGES.md).

### Xavfsizlik natijalari

Xavfsizlik ro'yxati ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), S1–S30) bo'yicha holat (R1 + R2):

| Holat | Bandlar |
|---|---|
| Bajarilgan, test bilan | S1 sirlar faqat `.env` da · S2 `__Host-` cookie lar · S3 admin 2FA · S4 rate limiting (login, takliflar, QR, kiosk, bot API) · S5/S19/S22 ruxsat serverda har so'rovda · S6 kiritilgan ma'lumot va rasm tekshiruvi · S8 bot webhook maxfiy tokeni · S20 ruxsat olinsa keyingi so'rov rad etiladi (web va bot) · S23 RLS, `db_app` da `BYPASSRLS` yo'q · S24 botda baza paroli yo'q, faqat ichki API · S25 audit log faqat INSERT + xesh zanjiri · S26 Better Auth testlari · S28 uch host cookie ajratilgan · S29 xodim faqat taklif bilan · S7 audit sahifasi (faqat superadmin, zanjir tekshiruvi) |
| Lokal sinovdan o'tgan, serverda emas | S17 shifrlangan zaxira va tiklash mashqi, S27 server (firewall, ichki tarmoq, nomli volume, resurs limitlari) — `infra/prod`, [docs/DEPLOY.md](docs/DEPLOY.md) |
| Bajarilgan, test bilan (R2) | S9–S15 (to'lov kalitlari shifrlangan, versiyalar, bekor qilish, 2FA bilan o'zgartirish, webhook imzosi va idempotentlik, summa serverda, karta ma'lumoti bizda yo'q) · S18 mustaqil review |
| Qisman (R2) | S16 (rozilik bor, mijoz ma'lumotini o'chirish yo'q) · S30 (mijozlar bazasi faqat o'z do'koniga, eksport ruxsat va audit bilan; obuna/obunadan chiqish yo'q — F33 reklama xabarlari qurilmagan) |

Mustaqil review lar (yangi sessiya, faqat kod berilgan; AGENTS.md 7-band):

| Sana | Nima tekshirildi | Topildi | Natija |
|---|---|---|---|
| 2026-12-14 | Auth (kirish, 2FA, sessiya, rate limit) | rate limit chetlab o'tilishi, ochiq Better Auth endpointlari, umumiy kalit, "qurilmaga ishonish" | Hammasi tuzatildi: 6 ta endpoint ruxsat ro'yxati, har hudud o'z kaliti, real-IP sarlavha, rol o'zgarsa sessiyalar tugaydi |
| 2026-12-20 | Stage 4 (rollar, takliflar, aksiyalar, promokod, QR) | 2 o'rta, 7 past | 8 tasi tuzatildi, 1 tasi qaror bo'yicha qoldirildi (#83) |
| 2026-12-20 | Stage 5 (ekranlar, kiosk, statistika) | 2 o'rta, 5 past | Hammasi tuzatildi: statistika chegaralari, limit tartibi, ekran o'chsa tokenlar bekor, `PUBLIC` huquqi olindi |
| 2026-12-20 | Stage 6 (bot, ichki API, bog'lash) | 1 o'rta, 5 past | Hammasi tuzatildi: ijarachi buyruqlari faqat shaxsiy chatda, poyga holati (upsert), so'rov hajmi chegarasi, umumiy limit |
| 2026-12-20 | Stage 7 (analitika, audit, SEO, production stack) | 2 yuqori, 3 o'rta, 4 past | Hammasi tuzatildi: migratsiya paroli faqat `tools` konteynerida, zaxira xatoda hech narsani o'chirmaydi, qidiruv limiti alohida jadvalda, IPv6 /64, HSTS, audit sahifasida xeshlar yashirin |
| 2026-12-21 | R2 (S18): to'lovlar va webhooklar, mijoz SMS kirishi, buyurtma, qaytarish va pul qaytarish, kassa, hisobotlar, SQL migratsiyalar | 1 o'rta, 5 past | Hammasi tuzatildi va test bilan: xodim/oylik o'zgarishi 2FA bilan, kassada terilgan telefon mijozga ulanmaydi, SMS limitlari qulf ostida, ikki marta "perform" bitta javob, olish kodi limiti kaliti, mijoz o'z qaytarishini baza darajasida tasdiqlay olmaydi |

Kritik topilma hech bir review da chiqmadi; Stage 7 dagi 2 ta yuqori topilma (server konfiguratsiyasi) reliz oldidan tuzatildi va sinab ko'rildi. Ochiq qolganlar: reverse proxy da `X-Real-IP` sozlash (deploy da), kiosk qurilmasida haqiqiy tekshiruv ro'yxati ([infra/kiosk/README.md](infra/kiosk/README.md)). Har review ning to'liq matni: [docs/decisions.md](docs/decisions.md).

## Dizayn v8 «Lola» (1.5.0 dan ilovada)

> Dasturchi to'rt variant ichidan tanladi (2026-12-27). Quyidagi rasmlar konsept: ilovaning ranglari, shrifti, kartalari, sayt sarlavhasi, kabinet va admin ramkasi 1.5.0 da shu uslubga o'tdi. Qavat xaritasi hozircha avvalgi "qog'oz" ko'rinishida, keyingi qadamda o'tadi. Ilovaning o'zidan olingan yangi skrinshotlar hali yo'q. Do'kon nomlari to'qima.

<img src="docs/screenshots/design-v8-lola-home.png" alt="Lola dizayni: bosh sahifa, binafsha banner, kategoriyalar doirachalari va aksiya kartalari" width="100%">

Lavanda fon, oq kartalar va yumshoq soya, har ekranda bitta binafsha asosiy tugma, aksiya va chegirmalar to'q sariq. Shrift Nunito: yumaloq, kirill harflari to'liq. Har rang juftining kontrasti WCAG AA dan yuqori (matn 15.8:1, kichik yozuv 4.5:1, binafsha tugmadagi oq matn 6.9:1).

| Rol | Rang |
|---|---|
| Fon | `#F5F2FF` |
| Karta | `#FFFFFF` |
| Matn | `#1D1533` |
| Asosiy amal | binafsha `#6A2BE0` |
| Aksiya, chegirma | to'q sariq `#C2410C` |
| Mavjud, tayyor | yashil `#15803D` |

<table>
<tr>
<td width="50%"><img src="docs/screenshots/design-v8-lola-admin.png" alt="Lola: admin analitikasi, oq sidebar, binafsha tanlangan bo'lim va KPI kartalari" width="100%"></td>
<td width="50%"><img src="docs/screenshots/design-v8-lola-store.png" alt="Lola: do'kon sahifasi, muqova, logotip, tovarlar va xaritada ko'rish tugmasi" width="100%"></td>
</tr>
<tr>
<td>Admin va kabinet: oq sidebar, tanlangan bo'lim binafsha.</td>
<td>Do'kon sahifasi: muqova, tovarlar, aksiya belgisi.</td>
</tr>
</table>

To'rt variant yonma-yon: `docs/screenshots/design-v8-variants.png`. Konsept fayllari: `docs/design/concept-v8-lola/` (`home.html`, `stores.html`, `store.html`, `cart.html`, `map.html`, `kiosk.html`, `admin.html`, `mobile.html`). Quyidagi v2 va v3 bo'limlari tarix uchun qoldi.

## Dizayn konsepti (kunduzgi, v2 — 1.5.0 dan Lola bilan almashtirildi)

> Konsept rasmlari (2026-12-14): dizayn yo'nalishini ko'rsatadi. Ilovaning hozirgi ko'rinishi — quyidagi Stage bo'limlaridagi skrinshotlarda. Do'kon nomlari to'qima, demo ma'lumot.

<img src="docs/screenshots/design-v2-day-site.png" alt="Kunduzgi dizayn: saytning bosh sahifasi, ochiq fon, qidiruv va aksiya kartasi" width="100%">

Ochiq fon, qora matn va yorqin urg'u ranglar; tugma va kartalar shaffof oyna (glass) uslubida. Konseptda har aksiyada "Yo'lni ko'rsatish" tugmasi bor; ilovada hozir ekran reklamalarida do'kon, raqam va qavat ko'rinadi, saytdagi aksiya sahifasi esa do'kon sahifasiga olib boradi (u yerdan "Xaritada ko'rish"); aksiyada to'g'ridan-to'g'ri yo'l tugmasi hali yo'q (F36).

<table>
<tr>
<td width="58%"><img src="docs/screenshots/design-v2-day-kiosk.png" alt="Kiosk ekrani: yuqorida reklama, pastda do'kon tanlash, xaritada yo'l va QR kod" width="100%"></td>
<td width="42%"><img src="docs/screenshots/design-v2-day-phone.png" alt="QR skanerlangandan keyin telefonda yo'l: xarita, qavatlar va bosqichma-bosqich ko'rsatma" width="100%"></td>
</tr>
<tr>
<td>Kiosk: reklama aylanadi, xaridor do'konni tanlaydi, xaritada yo'l chiziladi va QR chiqadi.</td>
<td>Telefon: QR skanerlangach yo'l ilova o'rnatmasdan ochiladi, Telegram botda ham.</td>
</tr>
</table>

Konsept fayli: `docs/design/concept-v2-day.html` (`?view=site`, `?view=kiosk`, `?view=phone`).

## Do'kon kabineti va admin paneli: dizayn v3 (ish rejimi; 1.5.0 dan Lola bilan almashtirildi)

> Konsept: do'konchi va markaz xodimi kun bo'yi ishlaydigan ekranlar. Stage 2B dan boshlab ilovada quriladi; ombor jurnali — R2 Stage 9, kassa va KPI — Stage 13. Do'kon va xodim nomlari to'qima.

To'q ramka, och neytral ish maydoni va har ekranda bitta yorqin tugma. Sof oq va sof qora o'rniga yumshoqroq ranglar, shunda ko'z charchamaydi; har bir rang juftining kontrasti WCAG AA dan yuqori.

| Rol | Rang |
|---|---|
| Ramka (sidebar) | `#131C2B` |
| Ish maydoni | `#F4F5F7` |
| Matn | `#1B2433` |
| Asosiy amal (bitta) | za'faron `#F5A524` |
| Havola, tanlangan | lojuvard `#1F5FBF` |

<img src="docs/screenshots/design-v3-cabinet.png" alt="Do'kon kabineti: chapda sidebar, yuqorida Tovar, Aksiya va Sotuv tezkor tugmalari, bugungi sotuv va kam qolgan tovarlar" width="100%">

Har ish 3 bosishgacha: **+ Tovar**, **Aksiya**, **Sotuv** har sahifada turadi (klaviaturada N, A, S).

<table>
<tr>
<td width="50%"><img src="docs/screenshots/design-v3-products.png" alt="Tovarlar katta rasmlar bilan, kartani sudrab tartiblash va rasm sifati belgisi" width="100%"></td>
<td width="50%"><img src="docs/screenshots/design-v3-customer.png" alt="Mijoz ko'radigan tovar sahifasi: katta rasm, kattalashtirish, narx va yo'lni ko'rsatish tugmasi" width="100%"></td>
</tr>
<tr>
<td>Tovarlar katta rasmlar bilan; kartani sudrab saralash; 4K/2K yoki "past sifat" belgisi.</td>
<td>Mijoz sahifasida rasm asosiy o'rinda, to'liq ekran va zoom; har ekranga mos o'lcham avtomatik.</td>
</tr>
<tr>
<td><img src="docs/screenshots/design-v3-pos.png" alt="Kassa: sotuvchi tanlanadi, tovar skanerlanadi, To'landi bosilganda sotildi deb yoziladi" width="100%"></td>
<td><img src="docs/screenshots/design-v3-ledger.png" alt="Ombor jurnali: ko'k jinsi 34, seriya 1132AB, kirimdan sotuvgacha yo'li" width="100%"></td>
</tr>
<tr>
<td>Kassa: sotuvchi nomi bilan; "To'landi" = sotildi + ombordan ayrildi + KPI, bitta tranzaksiyada.</td>
<td>Ombor jurnali: har dona tovarning yo'li (kirim, partiya/seriya, sotuv, qaytarish muddati).</td>
</tr>
<tr>
<td><img src="docs/screenshots/design-v3-staff.png" alt="Xodimlar va oylik: faqat oylik, faqat KPI yoki oylik va KPI, plan bonusi" width="100%"></td>
<td><img src="docs/screenshots/design-v3-bot.png" alt="Mijozning Telegram botida xaridlar tarixi rasmlar va qaytarish muddati bilan" width="100%"></td>
</tr>
<tr>
<td>Oylik: faqat oylik, faqat KPI yoki oylik + KPI; plan bajarilsa bonus. Do'kon egasi sozlaydi.</td>
<td>Mijoz botida xaridlari rasm bilan: chek yo'qolsa ham qaytarish muddati ko'rinadi.</td>
</tr>
</table>

Yana: ombor reviziyasi (`design-v3-stockcount.png`), rollar va ruxsatlar (`design-v3-roles.png`), superadmin (`design-v3-admin.png`), tungi rejim (`design-v3-night.png`), rang palitrasi (`design-v3-palette.png`). Konsept fayli: `docs/design/concept-v3-work.html`.

## Do'kon: kassa va kirim — dizayn v4 (konsept, tasdiq kutilmoqda)

Dasturchi bergan namunalar asosida: sensorli kassa (chapda menyu, o'rtada rasmli tovarlar va qoldiq belgisi, o'ngda doimiy chek, sotuvchi, mijoz va to'lov usuli), barmoq uchun katta variant oynasi (o'lcham, rang, partiya) va telefondan kirim (skaner → tasdiqlash → ro'yxat). Ranglar v3 "Lapis & Saffron"; hamma tugma kamida 48 px. Hali kod emas — kirim Stage 9 da, kassa Stage 13 da quriladi.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/design-v4-pos.png" alt="Sensorli kassa: rasmli tovarlar, qoldiq belgilari, o'ngda chek, mijoz telefoni, Naqd/Karta/QR va To'landi tugmasi" width="100%"></td>
<td width="50%"><img src="docs/screenshots/design-v4-intake.png" alt="Telefondan kirim: shtrix-kod skaneri, tovarni tasdiqlash (partiya, tannarx, soni), skanerlangan ro'yxat" width="100%"></td>
</tr>
</table>

Yana: variant oynasi (`design-v4-variant.png`), tovar kartasining 4 holati (`design-v4-card.png`). Konsept fayli: `docs/design/concept-v4-store.html`.

## R2 natijasi: savdo (1.0.0)

R2 (Stage 8–14) bilan portal ma'lumot vitrinasidan savdo tizimiga aylandi: do'kon o'z Payme, Click yoki ATMOS hisobini ulaydi va pul to'g'ridan-to'g'ri unga tushadi; xaridor saytda savatga soladi, telefon + SMS kod bilan kirib onlayn yoki olishda to'laydi; har onlayn to'lovga fiskal chek chiqadi; olib ketilgan tovarni qaytarish mumkin va pul hech qachon to'langandan ko'p qaytmaydi (buni baza ham tekshiradi); do'kon ombori, kassasi (sotuvchi PIN i bilan), xodimlari va oyligi shu yerda; har sotuv — saytdami, kassadami — bitta savdo jurnaliga tushadi. To'lov va kirish kodi chiqishdan oldin mustaqil tekshiruvdan o'tdi (yuqoridagi jadval). Provayderlarning sandbox hisoblari hali olinmagan (#89, #92): protokollar testlar va lokal so'rovlar bilan tekshirilgan, jonli to'lov markaz har do'kon uchun yoqmaguncha o'chiq.

## Hisobotlar va mijozlar bazasi (Stage 14)

Kabinetdagi "Savdo jurnali" tanlangan davr (Toshkent kunlari, bir yilgacha) va kanal (sayt, kassa) bo'yicha har sotuvni ko'rsatadi: vaqt, tovarlar, chegirma va promokod, to'lov usuli, sotuvchi, qaytarilgan pul; tepada jami tushum, chegirmalar, qaytarishlar va to'lov usullari ulushi. "CSV (Excel) yuklab olish" shu ro'yxatni faylga beradi — faylda `=`, `+`, `-`, `@` bilan boshlanadigan matn formula bo'lib ishlamaydi. "Mijozlar" sahifasida faqat shu do'kondan buyurtma qilgan mijozlar va faqat shu do'kondagi raqamlari (xaridlar, summa, oxirgi xarid, qaytarishlar, baho) ko'rinadi; boshqa do'kondagi xaridlar ko'rinmaydi. Mijozlarni faylga olish faqat markaz ruxsat bersa, har yuklab olish audit jurnaliga yoziladi. Markaz admin panelidagi "Savdo hisoboti" da barcha do'konlar savdosi, sayt ulushi, qaytarishlar ulushi va reyting bir jadvalda.

<table>
<tr>
<td colspan="2"><img src="docs/screenshots/stage14-journal-uz.png" alt="Kabinet: Savdo jurnali — davr va kanal filtri, tushum, chegirmalar, qaytarilgan pul, to'lov usullari ulushi va har bir sotuv qatori" width="100%"></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/stage14-customers-uz.png" alt="Kabinet: Mijozlar — faqat shu do'kondagi xaridlar soni, jami summa va oxirgi xarid" width="100%"></td>
<td width="50%"><img src="docs/screenshots/stage14-admin-sales-uz.png" alt="Admin: Savdo hisoboti — barcha do'konlar savdosi, to'lov usullari va qaytarishlar ulushi" width="100%"></td>
</tr>
</table>

<img src="docs/screenshots/stage14-journal-mobile-uz.png" alt="Telefonda Savdo jurnali: CSV yuklab olish, filtrlar va jami ko'rsatkichlar" width="260">

Rasmlardagi do'kon, xodim va mijozlar — lokal bazadagi namunaviy ma'lumot.

## Kassa, xodimlar va oylik (Stage 13)

Kabinetdagi "Sotuv (kassa)" sahifasida sotuvchi shtrix-kodni skanerlaydi (yoki SKU, nom bilan qidiradi), savatga soni bilan qo'shadi, kerak bo'lsa chegirma foizini (rolidagi chegaradan oshmaydi) kiritadi, to'lov usulini tanlaydi (naqd, Uzcard, Humo, Visa, Mastercard — terminal; Click yoki Payme QR), o'zini tanlab PIN kodini teradi va "To'landi" bosadi. Sotuv, ombordan ayirish va sotuvchining KPI si bitta amalda yoziladi; tugma ikki marta bosilsa ham sotuv bitta bo'ladi, ikki kassa oxirgi donani bir vaqtda sotsa biri "yetarli emas" deb javob oladi. "Qaytarish" bo'limida chek raqami bo'yicha qaytadigan tovar va soni belgilanadi; karta bilan to'langan bo'lsa pul terminal orqali, aks holda naqd qaytariladi. "Xodimlar" sahifasida do'kon egasi rollar (sotish, chegirma va chegarasi, qaytarish va boshqalar), xodimlar (rol, PIN, oylik turi, oklad, KPI foizi, oylik reja va bonus) va oylik hisobotini ko'radi: sotuv − qaytarish, KPI, oklad, reja bajarilsa bonus. Xodimlar hozircha kabinetga o'z logini bilan kirmaydi — har amal ularning PIN i bilan tasdiqlanadi; "Xodimlar" sahifasidagi har o'zgarish do'kon egasining 2FA kodi bilan (#94).

<table>
<tr>
<td width="50%"><img src="docs/screenshots/stage13-till-sell-uz.png" alt="Kassa: savatda 3 tovar, sotuvchi tanlangan, PIN, 5% chegirma va Uzcard bilan to'lov" width="100%"></td>
<td width="50%"><img src="docs/screenshots/stage13-till-return-uz.png" alt="Kassa: chek raqami bo'yicha qaytarish — tovar va soni, qaytaruvchi xodim" width="100%"></td>
</tr>
<tr>
<td colspan="2"><img src="docs/screenshots/stage13-staff-uz.png" alt="Xodimlar sahifasi: xodimlar ro'yxati, oylik hisoboti (sotuv, KPI, oklad, bonus) va rollar" width="100%"></td>
</tr>
</table>

## Qaytarish va reyting (Stage 12)

Olib ketilgan buyurtma sahifasida xaridor qaytarish muddatini ko'radi va so'rov yuboradi: qaysi tovar va nechta, sabab (yoqmadi, o'lcham, nuqson, boshqa), tavsif va ixtiyoriy rasm (telefon rasmi yuborishdan oldin kichraytiriladi, joylashuv ma'lumoti o'chiriladi). Muddatni markaz belgilaydi (sukut 10 kun, #93), do'kon uni faqat uzaytira oladi. Do'kon kabinetdagi "Qaytarishlar" da tovarni ko'radi: qabul qiladi (tovar sotuvga qaytadimi — belgilaydi) va pulni naqd beradi yoki butun onlayn buyurtmani to'lov tizimi orqali qaytaradi; yoki sababini yozib rad etadi. Qaytariladigan summani tizim to'langan narxdan (chegirma bilan) hisoblaydi va baza uni yana tekshiradi — hech qachon to'langandan ko'p qaytmaydi. Baho va sharhni faqat buyurtmani olib ketgan xaridor qo'yadi: yulduzlar darhol chiqadi, matnni markaz tekshiradi, do'kon javob yozadi; do'kon sahifasida o'rtacha baho va so'nggi sharhlar ko'rinadi.

## Fiskal chek (Stage 11)

Onlayn to'langan har buyurtmaga soliq cheki chiqadi. Buning uchun tovarda MXIK kodi, qadoq kodi va QQS stavkasi bo'lishi kerak — ular to'ldirilmagan tovarni faqat olishda to'lash mumkin. Payme chekni o'zi chiqaradi (biz tovar qatorlarini beramiz, yig'indisi to'lovga aynan teng). Click uchun chek "chiqish qutisi" jadvaliga to'lov bilan bir vaqtda yoziladi va server uni yuboradi, xato bo'lsa qayta urinadi; chek havolasi xaridorning buyurtma sahifasida chiqadi. Chiqmagan cheklar admin "To'lovlar" sahifasida va do'kon "Buyurtmalar" sahifasida ko'rinadi. Click maydonlari va karta oynasi (ATMOS) cheki sandboxda tasdiqlanadi (#92).

## Savat va buyurtmalar (Stage 10)

Xaridor do'kon sahifasida o'lcham yoki rangni tanlab "Savatga" bosadi. Savatdagi narx, chegirma va "bor / yo'q" har safar serverdan olinadi — brauzerdagi savatni o'zgartirib narxni tushirib bo'lmaydi. Buyurtma uchun telefon raqami va SMS kod bilan kiradi (parol yo'q). To'lov: onlayn (Payme, Click — Uzcard, Humo; karta oynasi — Uzcard, Humo, Visa, Mastercard) yoki do'konda olishda (naqd, karta, Click/Payme QR). Buyurtma berilishi bilan mahsulot bron bo'ladi: onlayn to'lovga 15 daqiqa, olib ketishga 72 soat; vaqt o'tsa bron o'zi qaytadi. Xaridor "Buyurtmalarim" da holatni va 6 xonali olish kodini (QR bilan) ko'radi; do'kon kabinetdagi "Buyurtmalar" da yangi buyurtmani ovoz bilan eshitadi, "Tayyor" qiladi va faqat shu kod bilan topshiradi. Har topshirilgan buyurtma yagona savdo jurnaliga yoziladi (keyin kassa ham shu yerga yozadi). SMS provayderi hali tanlanmagan (#37): lokal muhitda kod server logiga chiqadi.

## Ombor va variantlar (Stage 9)

Kabinetdagi "Ombor" sahifasi har tovar va variant (o'lcham, rang) bo'yicha javondagi, bron qilingan va sotuvga bor sonni ko'rsatadi. Kirim (partiya raqami, tannarx, sana), reviziya (sanalgan son — farq sabab bilan yoziladi) va tuzatish shu yerda; telefonda shtrix-kodni kamera bilan skanerlash mumkin. Har o'zgarish jurnalga yoziladi va o'zgartirilmaydi; qoldiq minusga tushmaydi — ikki kassa oxirgi donani bir vaqtda sota olmaydi. Saytda xaridor raqamni emas, faqat "bor / kam qoldi / tugagan" ni ko'radi.

## To'lov ulanishlari (Stage 8)

Kabinetdagi "To'lovlar" sahifasida do'kon o'z merchant hisobini ulaydi: provayderni tanlaydi (Payme, Click — Uzcard va Humo; ATMOS — Uzcard, Humo, Visa, Mastercard), kalitni kiritadi, 1 000 so'mlik sinov to'lovini o'z kartasi bilan qiladi va kalitni faollashtiradi. Pul to'g'ridan-to'g'ri do'kon hisobiga tushadi — portal orqali o'tmaydi. Kalit bazada shifrlangan, brauzerga faqat oxirgi 4 belgisi chiqadi; har o'zgarish 2FA kodi bilan va tarixga yoziladi. Haqiqiy buyurtma to'lovlarini markaz har do'kon uchun alohida yoqadi (sukut: o'chiq). Provayderlarning sandbox hisoblari hali olinmagan (#89): protokollar testlar va lokal so'rovlar bilan tekshirildi.

## Analitika, audit jurnali, SEO va deploy rejasi (Stage 7)

Admin "Analitika" sahifasi markazga qaysi do'kon va aksiya qiziqish uyg'otayotganini ko'rsatadi: sahifa ochilishi, do'kon kartochkalari, qidiruvlar (va topilmaganlari — yangi ijarachi uchun ishora), aloqa bosishlar va tashrif manbasi (QR stiker, kiosk, bot, Instagram, Telegram, qidiruv tizimi). Shaxsiy ma'lumot saqlanmaydi: faqat soatlik hisoblagichlar. "Audit jurnali" superadminga kim, qachon, nimani o'zgartirganini ko'rsatadi va xesh zanjiri butunligini tekshiradi. Sayt qidiruv tizimlari uchun `robots.txt`, `sitemap.xml` (3 til) va do'kon sahifalarida JSON-LD beradi. Production stack (`infra/prod`: Docker, Caddy, shifrlangan zaxira) lokal sinovdan o'tgan; serverga qo'yish tartibi va orqaga qaytarish — [docs/DEPLOY.md](docs/DEPLOY.md).

<table>
<tr>
<td width="50%"><img src="docs/screenshots/stage7-analytics-uz.png" alt="Admin: Analitika sahifasi — tashriflar, manbalar va qidiruvlar"></td>
<td width="50%"><img src="docs/screenshots/stage7-audit-uz.png" alt="Admin: Audit jurnali — filtrlar va xesh zanjiri tekshiruvi"></td>
</tr>
</table>

## Telegram bot (Stage 6)

Savdo markazining boti uch tilda (lotin, kirill, rus): do'kon qidirish (nomi, raqami yoki turi bo'yicha, istalgan yozuvda), do'kon kartasi (ish vaqti, telefon, xaritada yo'l, saytdagi sahifa), hozirgi aksiyalar, manzil va aloqa. Saytdagi "Telegramda ochish" tugmasi botda shu do'konni, QR stiker esa "Siz shu yerdasiz" xaritasini ochadi. Ijarachi kabinetdagi bir martalik havola bilan botni o'z akkauntiga ulaydi va `/mystore` da do'kon holati va aksiyalarini ko'radi. Bot bazaga ulanmaydi: faqat web ilovaning ichki API si orqali (`bot/`, `docs/DEPLOY.md`).

<img src="docs/screenshots/stage6-cabinet-telegram-uz.png" alt="Kabinet: Xavfsizlik sahifasida Telegram bot ulangan" width="70%">

## Ekranlar va kiosk (Stage 5)

Savdo markazidagi **reklama ekranlari** va **kiosklar** `ekran.<domen>` sahifasini ochadi. Admin panelda ekran qo'shiladi va bir martalik 8 xonali kod olinadi; qurilmada kod kiritiladi (kioskda ekrandagi raqam tugmalari bilan) — qurilma o'z tokenini oladi, admin uni istalgan payt uzadi. Marketing reklama (rasm yoki video, do'kon nomi va qavati bilan) yuklaydi va **pleylist-shablon** tuzadi: har joy uchun soniya, soat oralig'i va hafta kunlari, fon rangi yoki fon reklamasi. Internet uzilsa ekran keshdagi pleylistni davom ettiradi.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/stage5-b2-admin-template-uz.png" alt="Admin: pleylist-shablon, har joy uchun soniya, soat va hafta kunlari" width="100%"></td>
<td width="50%"><img src="docs/screenshots/stage5-d-admin-stats-uz.png" alt="Admin: ekran statistikasi, ko'rsatishlar, kiosk ochilishi, marshrutlar va QR" width="100%"></td>
</tr>
</table>

**Kiosk:** reklama ustida "Qayerga borasiz?" → ekrandagi klaviatura (lotin/kirill) va kategoriyalar → do'kon → xaritada "Siz shu yerdasiz"dan yo'l → telefonga QR. 60 soniya tegilmasa reklamaga qaytadi; server o'chsa ham qidiruv va marshrut ishlaydi. Kechasi ekranlar qora, mavzu Toshkent soati bo'yicha kunduzgi/tungi. Kiosk qurilmasi Ubuntu 24.04 + Chromium kiosk rejimida, systemd bilan o'zi yonadi va yiqilsa qayta ochiladi: `infra/kiosk`.

<table>
<tr>
<td width="34%"><img src="docs/screenshots/stage5-c-kiosk-ads-uz.png" alt="Kiosk: reklama va pastda Qayerga borasiz tugmasi" width="100%"></td>
<td width="33%"><img src="docs/screenshots/stage5-c-kiosk-search-uz.png" alt="Kiosk: ekrandagi klaviatura, kategoriyalar va do'konlar" width="100%"></td>
<td width="33%"><img src="docs/screenshots/stage5-c-kiosk-route-uz.png" alt="Kiosk: marshrut va telefonga QR" width="100%"></td>
</tr>
</table>

## Aksiyalar, promokodlar, QR nuqtalar va rollar (Stage 4)

Do'kon kabinetida o'z tovarlariga **aksiya** qo'yadi: sarlavha va shart 3 tilda, sanalar, banner (kamida 1600 px). Do'kon tekshiruvda bo'lsa, aksiya markaz tasdiqlagandan keyin saytga chiqadi; muddat tugagach o'zi yo'qoladi (buni baza hal qiladi, jadval kutilmaydi). Markaz butun savdo markazi uchun kampaniya (Black Friday) qiladi.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/stage4-a-cabinet-edit-uz.png" alt="Kabinet: aksiya tahriri, banner va tovarlar" width="100%"></td>
<td width="50%"><img src="docs/screenshots/stage4-a-site-detail-uz.png" alt="Sayt: aksiya sahifasi va tovarlar" width="100%"></td>
</tr>
</table>

**Promokod:** do'kon (yoki markaz — hamma do'konda ishlaydi) foiz yoki summa chegirmali kod yaratadi, muddat va limit bilan. Kassada kodni tekshiradi va ishlatadi: chegirma so'mda hisoblanadi va qayd qilinadi. Limitni baza ushlab turadi: ikki kassa bir vaqtda oxirgi kodni ishlata olmaydi. Aksiyaga bog'langan faol kod aksiya sahifasida chiqadi.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/stage4-b-cabinet-till-uz.png" alt="Kabinet: kassada promokod, yangi promokod va ro'yxat" width="100%"></td>
<td width="50%"><img src="docs/screenshots/stage4-b-admin-codes-uz.png" alt="Admin: barcha promokodlar, ishlatilgani va berilgan chegirma" width="100%"></td>
</tr>
</table>

**QR nuqtalar:** kirish, lift va eskalator yonidagi stikerda qisqa havola `[domen]/q/<kod>`. Skanerlansa xarita "Siz shu yerdasiz" nuqtasidan ochiladi (yoki bot, yoki tanlov sahifasi), til telefondan olinadi. Admin har stiker uchun bugun / 7 / 30 kunlik skanerlarni (sayt va bot alohida) va 30 kunlik grafikni ko'radi, stikerni SVG qilib chop etadi.

<table>
<tr>
<td width="65%"><img src="docs/screenshots/stage4-c-admin-qr-detail-uz.png" alt="Admin: QR nuqta sahifasi, hisoblagichlar, grafik va chop etiladigan stiker" width="100%"></td>
<td width="35%"><img src="docs/screenshots/stage4-c-phone-scan-ru.png" alt="Telefon: QR skanerlangandan keyin xarita, Siz shu yerdasiz nuqtasi" width="100%"></td>
</tr>
</table>

**Rollar konstruktori:** superadmin kod yozmasdan rol ochadi (bo'limlar: katalog, moderatsiya, xarita va QR, aksiyalar va promokodlar — yo'q / ko'rish / tahrir) va xodimni bir martalik havola bilan taklif qiladi (72 soat). Xodim faqat ruxsat berilgan bo'limlarni ko'radi.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/stage4-e2-role-edit-uz.png" alt="Admin: rol tahriri, bo'limlar bo'yicha huquqlar" width="100%"></td>
<td width="50%"><img src="docs/screenshots/stage4-e3-invite-created-uz.png" alt="Admin: taklif havolasi yaratildi" width="100%"></td>
</tr>
</table>

## Xarita: muharrir, sayt xaritasi va marshrut (Stage 3)

Superadmin admin panelidagi **Xarita** muharririda qavatlarni chizadi: zonalar (to'rtburchak, ko'pburchak), lift, zina, eskalator, belgilar va yo'laklar tarmog'i; zonani do'konga bog'laydi. Nashrdan oldin tekshiruv bog'lanmagan, ustma-ust va yo'lakka ulanmagan zonalarni ko'rsatadi. Qoralama saytda ko'rinmaydi, nashrni faqat superadmin qiladi, eski versiyadan qoralama ochish mumkin. Hozirgi pilot xarita (3 qavat, har birida 18 ta to'qima do'kon) `npm run demo:map` bilan yaratilgan va muharrirda tekshirilib nashr qilingan.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/stage3a-editor-floor1-uz.png" alt="Admin: xarita muharriri, 1-qavat zonalari, asboblar paneli" width="100%"></td>
<td width="50%"><img src="docs/screenshots/stage3b-publish-dialog-uz.png" alt="Nashr oynasi: tekshiruv natijalari va izoh maydoni" width="100%"></td>
</tr>
</table>

Xaridor saytdagi xaritada qavat tanlaydi, do'konni bosadi: panelda logo, raqam, tovarlar va do'kon ichidan rasmlar. Kategoriya tanlansa, qaysi qavatda nechta do'kon borligi chiqadi. "Yo'l" bosilsa — lift, zina yoki eskalator orqali eng qisqa yo'l, qadamlar tomon, metr va daqiqa bilan; "faqat lift" varianti bor.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/stage3c-map-store-panel-uz.png" alt="Sayt xaritasi: tanlangan do'kon paneli, logo va tovarlar" width="100%"></td>
<td width="50%"><img src="docs/screenshots/stage3d-route-floor1-uz.png" alt="Marshrut: 1-qavatdan eskalatorga, qadamlar ro'yxati" width="100%"></td>
</tr>
<tr>
<td><img src="docs/screenshots/stage3c-map-category-uz.png" alt="Kategoriya bo'yicha qavatlar: har qavatda nechta do'kon" width="100%"></td>
<td><img src="docs/screenshots/stage3d-route-floor3-uz.png" alt="Marshrut: 3-qavatda do'kongacha" width="100%"></td>
</tr>
</table>

Kiosk yoki kompyuterda marshrut panelida **"Telefonga olish"** QR kodi chiqadi: telefonda skanerlansa, o'sha yo'l o'zi ochiladi. Do'kon sahifasi va xarita panelida **"Telegramda ochish"** tugmasi (bot nomi `TELEGRAM_BOT_USERNAME` da; bo'sh bo'lsa tugma ko'rinmaydi). Do'kon kabinetida **"Do'kon rasmlari"** bo'limi: 6 tagacha ichki rasm, markaz tasdiqlagandan keyin saytda chiqadi.

<table>
<tr>
<td width="40%"><img src="docs/screenshots/stage3-phone-qr-kiosk-uz.png" alt="Kiosk: marshrut paneli va Telefonga olish QR kodi" width="100%"></td>
<td width="25%"><img src="docs/screenshots/stage3-phone-qr-route-mobile-uz.png" alt="QR skanerlangandan keyin telefonda ochilgan marshrut" width="100%"></td>
<td width="35%"><img src="docs/screenshots/stage3-cabinet-store-photos-reviewed-uz.png" alt="Kabinet: do'kon rasmlari, Saytda va Qaytarildi holatlari sababi bilan" width="100%"></td>
</tr>
</table>

## Sayt: do'konlar va qidiruv (Stage 2D)

Xaridor `localhost:3000` da do'kon nomini, raqamini yoki turini yozadi — lotin, kirill yoki rus harfida: «Шарқ», "Sharq" va "ШАРК" bir xil natija beradi. Do'konlar ro'yxatida kategoriya bo'yicha filtr, do'kon sahifasida logo, ish vaqti, telefon, Telegram va saytga chiqarilgan tovarlar (chegirma, "Tugagan" belgisi). Tovar rasmiga bosilsa to'liq ekranda ochiladi. Saytda faqat markaz tasdiqlagan tovarlar va nashr qilingan do'konlar ko'rinadi — buni baza (Row Level Security) ham tekshiradi.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/stage2d-site-search-cyrillic-uz.png" alt="Do'konlar sahifasi: kirillda «Шарқ» deb qidirilganda Sharq Libos topildi" width="100%"></td>
<td width="50%"><img src="docs/screenshots/stage2d-site-store-uz.png" alt="Do'kon sahifasi: logo, ish vaqti, aloqa va tovarlar to'ri" width="100%"></td>
</tr>
<tr>
<td><img src="docs/screenshots/stage2d-site-lightbox-uz.png" alt="Saytda tovar rasmi to'liq ekranda" width="100%"></td>
<td><img src="docs/screenshots/stage2d-site-stores-mobile-ru.png" alt="Telefonda do'konlar ro'yxati rus tilida" width="60%"></td>
</tr>
</table>

## Markaz tekshiruvi va ruxsatlar (Stage 2C)

Tekshiruv yoqilgan do'kon yangi tovar qo'shsa yoki saytdagi tovarning nomi, tavsifi yoki rasmini o'zgartirsa, tovar "Tekshiruvda" holatiga o'tadi. Markaz xodimi admin panelidagi **Moderatsiya** navbatida rasmlar va uch tildagi matnni ko'rib, tasdiqlaydi yoki sabab yozib qaytaradi; do'kon sababni tovar panelida ko'radi. Narx, chegirma va mavjudlik tekshiruvsiz darhol o'zgaradi (ASSUMPTION, OPEN_QUESTIONS #65).

<table>
<tr>
<td width="50%"><img src="docs/screenshots/stage2c-admin-moderation-uz.png" alt="Admin: moderatsiya navbati, tovar rasmlari, uch tildagi nom va tavsif, Tasdiqlash va Qaytarish tugmalari" width="100%"></td>
<td width="50%"><img src="docs/screenshots/stage2c-cabinet-returned-uz.png" alt="Kabinet: markaz qaytargan tovar va qaytarish sababi" width="100%"></td>
</tr>
</table>

Superadmin har do'kon uchun ruxsatlarni belgilaydi: kontentni kim yuritadi (do'kon, markaz yoki ikkalasi), tovar tahrirlash, markaz tekshiruvi, aksiyalar, savdo bo'limi, olib ketish/yetkazish va boshqalar. Kabinet menyusi shunga qarab o'zgaradi: ruxsat berilmagan bo'lim ko'rinmaydi. Do'kon logosini admin yuklaydi (kvadratga sig'diriladi, kesilmaydi).

<table>
<tr>
<td width="62%"><img src="docs/screenshots/stage2c-admin-permissions-uz.png" alt="Admin: do'kon ruxsatlari matritsasi, kontent rejimi va bayroqlar" width="100%"></td>
<td width="19%"><img src="docs/screenshots/stage2c-cabinet-nav-before-uz.png" alt="Kabinet menyusi oldin: Buyurtmalar bor, Sotuv yo'q" width="100%"></td>
<td width="19%"><img src="docs/screenshots/stage2c-cabinet-nav-after-uz.png" alt="Kabinet menyusi keyin: Sotuv paydo bo'ldi, Buyurtmalar yo'qoldi" width="100%"></td>
</tr>
</table>

Yana: tekshiruvga yuborilgan tovar (`stage2c-cabinet-sent-review-uz.png`), "Tekshiruvda" filtri (`stage2c-cabinet-pending-filter-uz.png`), admin bosh sahifasidagi moderatsiya kartasi (`stage2c-admin-home-uz.png`), logo yuklash (`stage2c-admin-logo-uz.png`), noma'lum do'kon sahifasi (`stage2d-site-notfound-uz.png`).

## Do'kon kabineti ilovada: tovarlar va katta rasmlar (Stage 2B)

Do'kon egasi `kabinet.localhost:3000` da tovar qo'shadi, 2K–4K rasmlarini yuklaydi va tovarlarni ⠿ tutqichdan ushlab sudrab tartiblaydi — barmoq (sensorli monoblok), sichqoncha yoki qalam bilan; saytda ham shu tartibda chiqadi. Rasm ustiga bossangiz to'liq ekranda ochiladi: barmoq bilan surib keyingi rasm, ikki barmoq bilan kattalashtirish, ikki marta tegish — 2.5×. Har rasmda sifat belgisi (4K / 2K / Past sifat); tepada holat bo'yicha filtr (Saytda, Qoralama, Yashirin, Past sifat). T tugmasi — Tovarlar.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/stage2b-products-grid-uz.png" alt="Kabinetdagi tovarlar: katta rasmli kartalar, tutqich va tartib raqami, sifat belgisi, chegirma, holat filtri" width="100%"></td>
<td width="50%"><img src="docs/screenshots/stage2b-lightbox-uz.png" alt="Rasm ustiga bosilganda to'liq ekranli ko'rish oynasi: rasm, hisoblagich, kichik rasmlar qatori" width="100%"></td>
</tr>
<tr>
<td><img src="docs/screenshots/stage2b-touch-monoblock-uz.png" alt="Sensorli monoblok 1366×768: jinsi barmoq bilan birinchi o'ringa sudralgan, Tartib saqlandi" width="100%"></td>
<td><img src="docs/screenshots/stage2b-lightbox-pinch-uz.png" alt="Ikki barmoq bilan kattalashtirilgan rasm (pinch zoom)" width="100%"></td>
</tr>
<tr>
<td><img src="docs/screenshots/stage2b-product-photos-uz.png" alt="Tovar paneli: yuklangan 4K rasmlar, asosiy rasm belgisi, yangi rasm qo'shish maydoni" width="100%"></td>
<td><img src="docs/screenshots/stage2b-products-mobile-uz.png" alt="Telefonda tovarlar: ikki ustun" width="100%"></td>
</tr>
</table>

Tezlik (sensorli 1366×768 qurilma, dev rejim, Playwright + CDP touch): tegish → rasm ko'rindi **22 ms**, tiniq 1600 px nusxa **94 ms**, surish → keyingi rasm **16–17 ms**. Yuklama testi (production build, bitta Node jarayon, 100 parallel): `/media` ~365 so'rov/s, p95 ~350 ms, xatosiz; bitta foydalanuvchi uchun `/media` p50 3 ms.

Yana: qoralama filtri (`stage2b-products-filter-draft-uz.png`), barmoq bilan ochilgan rasm (`stage2b-lightbox-touch-uz.png`), sudrab joylangandan keyin (`stage2b-products-dragged-uz.png`), xato bilan yangi tovar (`stage2b-product-new-errors-uz.png`), bo'sh ro'yxat (`stage2b-products-empty-uz.png`), kabinet bosh sahifasi (`stage2b-cabinet-home-uz.png`), tungi rejim (`stage2b-products-night-uz.png`), kirill va rus (`stage2b-product-edit-cy.png`, `stage2b-products-ru.png`), admin panel v3 da (`stage2b-admin-stores-v3-uz.png`, `stage2b-admin-store-edit-v3-uz.png`).

Rasmlar: asl nusxa yopiq papkada saqlanadi (EXIF/GPS tashqariga chiqmaydi), mijozga faqat 480–3840 px WebP nusxalar `/media/p/<id>/<kenglik>.webp` orqali beriladi. JPG, PNG, WebP; 30 MB gacha; uzun tomoni kamida 1600 px (faqat sifatli rasm, #58); tovarga 8 tagacha. iPhone HEIC hozircha qabul qilinmaydi (OPEN_QUESTIONS #58).

## Uchta kirish nuqtasi, uchta til

<img src="docs/screenshots/stage2-home-day-uz.png" alt="Saytning bosh sahifasi kunduzgi dizaynda, o'zbek lotin tilida" width="100%">

Kechqurun (18:00 dan) yoki telefonda qorong'i rejim yoqilganda sayt o'zi tungi rangga o'tadi; yuqoridagi tugma bilan qo'lda ham almashtiriladi.

<img src="docs/screenshots/stage2-home-night-uz.png" alt="Saytning bosh sahifasi tungi rejimda" width="100%">

Bitta ilova uchta manzilda ishlaydi: `[domen]` (sayt), `admin.[domen]` (superadmin paneli), `kabinet.[domen]` (do'kon kabineti). Har manzil faqat o'z bo'limini ochadi va o'z cookie sini saqlaydi. Interfeys o'zbek lotin (`/uz`), o'zbek kirill (`/cy`) va rus (`/ru`) tillarida.

## Xodimlar faqat taklif bilan va 2FA bilan kiradi

<img src="docs/screenshots/stage1c-admin-2fa-setup-uz.png" alt="Ikki bosqichli himoyani yoqish: QR kod va zaxira kodlar" width="100%">

Ro'yxatdan o'tish yo'q: superadmin xodimga bir martalik taklif havolasini beradi (72 soat), xodim tugma bilan parol o'rnatadi. Markaz xodimlari uchun 2FA (authenticator ilovasidagi kod) majburiy, telefon yo'qolsa 10 ta bir martalik zaxira kod bor. Do'kon egasi admin paneliga, markaz xodimi do'kon kabinetiga kira olmaydi. Parolni taxmin qilish daqiqasiga 5 urinish bilan cheklangan.

## Do'kon faqat o'z ma'lumotini ko'radi

Ma'lumotlar bazasi darajasida ham himoya bor (PostgreSQL Row Level Security): ilova kodida xato bo'lsa ham, bir do'kon boshqa do'konning ma'lumotini o'qiy yoki o'zgartira olmaydi. O'zgarishlar jurnali faqat qo'shiladi va xesh zanjiri bilan himoyalangan: eski yozuvni o'zgartirib bo'lmaydi.

---

# 2-qism: dasturchilar uchun

## Tuzilishi

- **Web ilova** (`web/`): Next.js 16 (App Router, `proxy.ts` host va til bo'yicha yo'naltiradi), next-intl, Tailwind 4.
- **Baza** (`web/prisma/`): PostgreSQL 16, Prisma 7; `db_migrator` (migratsiya) va `db_app` (ilova, RLS ga bo'ysunadi) rollari; append-only audit log.
- **Kirish** (`web/src/server/auth*.ts`): Better Auth, admin va kabinet uchun alohida nusxa, TOTP 2FA, rate limit.
- **Infra** (`infra/`): lokal PostgreSQL uchun Docker Compose.
- **CI** (`.github/workflows/ci.yml`): lint, unit va DB testlari, migratsiya, build, type check.
- `GET /health` — `{"status":"ok","version":"0.4.0","db":"ok"}` (versiya ildizdagi `VERSION` faylidan).

## Lokal ishga tushirish

```bash
git clone https://github.com/abdullaevmirshohid97-hue/mall-portal.git && cd mall-portal
git config core.hooksPath scripts/git-hooks   # sir, .env yoki kalit fayli commitga kirmasin
cp infra/.env.example infra/.env          # uzun tasodifiy parollar yozing
docker compose -f infra/docker-compose.dev.yml --env-file infra/.env up -d
cd web && cp .env.example .env            # ulanishlar, BETTER_AUTH_SECRET, ADMIN_ORIGIN, CABINET_ORIGIN
npm install && npm run db:deploy
npm run staff:create -- --email boss@example.uz --name "Ism" --role superadmin
npm run demo:map                          # ixtiyoriy: 3 qavatli demo xarita qoralamasi (to'qima do'konlar)
npm run dev                               # http://localhost:3000, http://admin.localhost:3000, http://kabinet.localhost:3000
npm test && npm run test:db               # unit va DB testlari
cd .. && python -m unittest discover -s scripts/tests   # hook testlari
```

Claude Code ni repo ildizida (`mall-portal/`) oching: `.claude/settings.json` dagi hooklar (prompt logi, sir tekshiruvi) faqat shunda ishlaydi.

Batafsil: [web/README.md](web/README.md).

## Deploy

Server hali yo'q (dasturchi qarori). Production stack `infra/prod` da tayyor va lokal sinovdan o'tgan; to'liq tartib, deploydan keyingi tekshiruv (`scripts/smoke.sh`) va orqaga qaytarish: [docs/DEPLOY.md](docs/DEPLOY.md).

## Hujjatlar

[PRD](docs/PRD.md) · [Arxitektura](docs/ARCHITECTURE.md) · [Bosqichlar](docs/STAGES.md) · [Qarorlar](docs/decisions.md) · [Changelog](CHANGELOG.md) · [Ochiq savollar](docs/OPEN_QUESTIONS.md)

<sub>Mohirdev end-to-end shabloni asosida qurilgan, qarang: guide/README.md.</sub>

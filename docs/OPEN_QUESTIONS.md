# Ochiq savollar va kutilayotgan qarorlar

> Loyiha to'xtab qolmasligi uchun AI ba'zan biror narsani **taxmin qiladi**. Bu taxminlar yo'qolmasligi kerak:
> har biri shu yerga yoziladi, kim hal qilishi kerakligi bilan — **buyurtmachi** (stakeholder) yoki **dasturchi** (siz).
> Qaror qabul qilingach: holat `hal qilindi`, javob yoziladi va qaror `decisions.md` ga ko'chiriladi.
>
> 2026-12-13: buyurtmachining TZ v1.0 (`projects/mall-portal/inputs/04-texnik-topshiriq.md`) ko'p savollarga javob berdi.

| # | Savol | Kim hal qiladi | Hozircha nima taxmin qilindi | Nega muhim | Holat | Javob |
|---|---|---|---|---|---|---|
| 1 | "to'lov moslashgan" degani nima: onlayn to'lovmi yoki "to'liq moslashgan" (responsive)? | buyurtmachi | Dasturchi: ikkalasi ham | To'lov doira va xavfsizlikni oshiradi | hal qilindi (TZ) | Responsive MVP da shart; onlayn to'lov 3-bosqichda (Click/Payme, huquqiy tekshiruvdan keyin) |
| 2 | Marketplace birinchi versiyada kerakmi? | buyurtmachi | Dasturchi: v1 da Telegram bot ichida | MVP hajmi | hal qilindi (TZ), dasturchi qarori kutilmoqda | MVP da yo'q; "tasdiqlangan iqtisodiyotsiz kiritilmasin"; buyurtma/bron 3-bosqich |
| 3 | Do'konlar ma'lumotni bot orqali yangilaydimi? | buyurtmachi | Dasturchi: ha | Bot ish hajmi | hal qilindi (TZ) | Ha: ijarachi bot yoki kabinet orqali mahsulot, narx, aksiya qo'shadi; admin tasdiqlaydi |
| 4 | Nechta qavat va do'kon bor? Qavat rejalari bormi? | buyurtmachi | Demo ma'lumot; pilot 1-qavat 10–15 do'kon, keyin qolgan qavatlar (5–10 bo'lishi mumkin) — tizim cheksiz qavatga, xarita muharriri bilan (dasturchi 2026-12-14) | Xarita va baza | qisman (aniq soni va rejalar hali yo'q) | |
| 5 | Qaysi tillar? | buyurtmachi | uz, ru | Kontent hajmi | hal qilindi (TZ) | O'zbek (lotin va kirill bo'yicha qidiruv) va rus |
| 6 | Kontentni kim yangilaydi? | buyurtmachi | Ikkalasi ham | Rollar | hal qilindi (TZ) | Rollar: superadmin, kontent-menejer, ijarachi, analitik |
| 7 | Aksiyalar markazdanmi yoki do'konlardanmi? | buyurtmachi | — | Aksiya egasi | hal qilindi (TZ) | Har bir aksiya qaysi do'konga tegishli ekani ko'rsatiladi; muddat o'tsa avtomatik yopiladi |
| 8 | Referens qilingan boshqa savdo markazi sayti qaysi? | buyurtmachi | Research da o'xshash saytlar o'rganiladi | Xarita kutilmasi | ochiq | |
| 9 | Professional rasm va dron videosi bormi? | buyurtmachi | Demo uchun stock media | Dizayn | ochiq (TZ: "haqiqiy fotosuratlar" kerak, lekin hali berilmagan) | |
| 10 | Byudjet, muddat, domen/hosting kimda? | buyurtmachi | Portfolio: bepul hosting, 1–2 hafta | Stack, deploy | qisman (TZ) | Domen, kod, repo, baza buyurtmachi egaligida; byudjet va sana hali ochiq |
| 11 | Muvaffaqiyat qanday o'lchanadi? | buyurtmachi | — | Metrikalar | hal qilindi (TZ) | Qidiruv → kartochka, kartochka → aloqa bosish, aksiya ko'rish, QR o'tishlar, to'liq kartochkalar ulushi, xarita xatolari |
| 12 | Onlayn to'lov nima uchun? | dasturchi, buyurtmachi | Dasturchi: mahsulot xaridi | To'lov ob'ekti | qayta hal qilindi (dasturchi, 2026-12-14) | Do'kon katalogidagi tovar xaridi; barcha usullar yuristlar tekshiruvidan keyin ishlaydi (PRD v0.3 F22; #24). Avvalgi javob: "MVP da to'lov yo'q (TZ 3-bosqich)" |
| 13 | Ijarachi o'zgarishini kim tasdiqlaydi? | buyurtmachi | AI: oldindan moderatsiya yo'q | Kontent sifati | hal qilindi (TZ) | Admin tasdig'idan keyin chiqadi; o'zgarishlar tarixi saqlanadi |
| 14 | Qaysi funksiyalar birinchi? | dasturchi | AI tavsiyasi (brainstorm/03) | Muddat | hal qilindi | TZ MVP + marshrut Should (PRD v0.2, #18); aniq tartib STAGES.md da (Faza 3) |
| 15 | Yetkazib berish kerakmi? | buyurtmachi | Faqat olib ketish | Logistika | hal qilindi (TZ) | 3-bosqich |
| 16 | Kelajakdagi onlayn sotuvda sotuvchi kim (do'kon yoki markaz)? | buyurtmachi | Bu MVP ga ta'sir qilmaydi | To'lov va yuridik shartnoma | hal qilindi (dasturchi, 2026-12-14) | Har do'kon — sotuvchi; markaz — nazoratchi, barcha do'konlar savdosi analitikasini ko'radi |
| 17 | Marshrut qayerdan boshlanadi? | buyurtmachi | Foydalanuvchi tanlaydi | Indoor joylashuv | hal qilindi (TZ) | 2-bosqich: kirish, lift, eskalator yonidagi QR kod "Siz shu yerdasiz" |
| 18 | Marketplace, to'lov va marshrut: TZ ga amal qilamizmi yoki brainstormdagi kengroq doirani saqlaymizmi? | dasturchi | AI: TZ ga amal qilish, marshrut "Should" | Butun loyiha hajmi | hal qilindi (dasturchi, 2026-12-13) | TZ MVP + xaritada marshrut "Should"; marketplace va to'lov 3-bosqich, QR 2-bosqich |
| 19 | 2FA, 99.5% mavjudlik, kunlik backup, CSV import portfolio demo uchun to'liq kerakmi? | dasturchi | ASSUMPTION: 2FA va CSV import qilinadi; 99.5% SLA va backup DEPLOY.md da reja sifatida | 1–2 hafta muddat | ochiq | |
| 20 | «Poytaxt» haqiqiy nommi? Topshiriq qoidasi o'ylab topilgan nom ishlatishni so'raydi | dasturchi | ASSUMPTION: TZ dagi nom o'zi o'ylab topilgan, uni ishlatamiz | Maxfiylik | ochiq | |
| 21 | Mijoz profili (saqlangan do'konlar, aksiyalar, xabarnomalar) kerakmi? TZ da yo'q, dasturchi so'radi (2026-12-13) | buyurtmachi | ASSUMPTION: ixtiyoriy, Telegram orqali kirish; saytdan ro'yxatsiz foydalanish mumkin; profilni o'chirish tugmasi bor | Doira, shaxsiy ma'lumot va rozilik | ochiq | |
| 22 | Interfeys tili: TZ "o'zbek va rus" deydi; dasturchi UI ni 3 variantda so'radi (lotin, kirill, rus). Kirill matnlarini kim tarjima qiladi? | buyurtmachi | ASSUMPTION: kirill matni lotindan avtomatik transliteratsiya, admin tuzatishi mumkin | Kontent hajmi | ochiq | |
| 23 | Mehmonlar uchun xizmatlar ro'yxati, parking (sathlar, joylar soni, narx), kirishlar va jamoat transporti ma'lumoti | buyurtmachi | ASSUMPTION: maketda namuna ro'yxat (Wi-Fi, aravacha, bolalar xonasi, namozxona, yo'qolgan buyumlar, bankomat; parking P1/P2; janubiy va g'arbiy kirish) | Xizmatlar sahifasi va do'kon kartasidagi «eng yaqin kirish» qatori | ochiq | |
| 24 | Onlayn to'lov, oferta, qaytarish qoidalari, fiskal chek va shaxsiy ma'lumot talablari bo'yicha huquqiy xulosa | buyurtmachi (yuristlar) | ASSUMPTION: to'lov "o'chirilgan" holda quriladi, test muhitida tekshiriladi, xulosadan keyin yoqiladi | To'lovni ishga tushirish sharti | ochiq | |
| 25 | Qaysi litsenziyali to'lov tashkiloti (agregator)? U har do'konga pulni alohida o'tkaza oladimi (marketplace / split)? Komissiyalar? | dasturchi + buyurtmachi | ASSUMPTION: bitta agregator Uzcard, Humo, Visa/MC, Apple/Google Pay, Click, Payme, UzQR ni bitta API da beradi; tanlov RESEARCH.md da | Har do'kon sotuvchi bo'lgani uchun split majburiy | ochiq | |
| 26 | Reyting qoidalari: kim baho qo'yadi, sharh moderatsiyasi, do'kon javob bera oladimi? | buyurtmachi | ASSUMPTION: faqat xarid qilganlar 1–5 baho va sharh; sharh admin moderatsiyasidan o'tadi; do'kon javob yozadi | Reyting ishonchliligi | ochiq | |
| 27 | Yetkazib berish kerakmi yoki faqat do'kondan olib ketish? | buyurtmachi | ASSUMPTION: avval do'kondan olib ketish (click & collect); yetkazish keyin (TZ: 3-bosqich) | Buyurtma oqimi, narx | ochiq | |
| 28 | Muddat: savdo moduli (katalog, to'lov, buyurtma, qaytarish, reyting, jurnal) qo'shilgach 2 hafta yetmaydi. Ikki relizga bo'lamizmi? | dasturchi | Taklif: 1-reliz (2 hafta) — TZ MVP + xarita muharriri + QR + standart + promokod + integratsiya + katalog; 2-reliz (+3–4 hafta) — to'lov, buyurtma, qaytarish, reyting, savdo jurnali; to'lov yuristlar tasdig'idan keyin yoqiladi | Reja va STAGES.md | ochiq | |
| 29 | Qaytarish muddati va qoidasi har do'konda o'zimi yoki markaz uchun yagonami? | buyurtmachi | ASSUMPTION: markaz yagona minimal qoidani belgilaydi (qonun doirasida), do'kon kengaytirishi mumkin | Qaytarish oqimi | ochiq | |

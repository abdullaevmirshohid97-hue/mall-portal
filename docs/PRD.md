# PRD — Product Requirements Document

> Faza 1 da birinchi versiya (nima va nega), Faza 3 da batafsil versiya.
> Stakeholder hal qilishi kerak bo'lgan savollar → `OPEN_QUESTIONS.md`. Taxminlar **ASSUMPTION** deb belgilanadi.

- **Versiya:** 0.2 · **Sana:** 2026-12-13 · **Holat:** draft (doira hal qilindi: TZ MVP + marshrut Should, OPEN_QUESTIONS #18)
- **Loyiha:** «Poytaxt» savdo majmuasi (Toshkent) uchun raqamli portal (`projects/mall-portal`)
- **Manbalar:** 3 ta ovozli xabar, buyurtmachining TZ v1.0 (`projects/mall-portal/inputs/04-texnik-topshiriq.md`), `docs/brainstorm/01–04`

> v0.1 dan farqi: buyurtmachining TZ si keldi. Marketplace va onlayn to'lov 3-bosqichga, marshrut
> 2-bosqichga o'tdi (TZ bo'yicha); bot ma'lumot botiga aylandi; analitika, rollar, moderatsiya,
> audit jurnali qo'shildi. Qavatlar, do'konlar, rasmlar **demo ma'lumot** (OPEN_QUESTIONS #4, #9).

## 1. Muammo
Savdo majmuasiga kelgan yoki kelishni rejalashtirayotgan odam kerakli do'kon qaysi qavatda ekanini
bilmaydi va qidirib vaqt yo'qotadi. Majmuada aksiyalarni e'lon qiladigan, premium darajasini
ko'rsatadigan raqamli vitrina yo'q. Ijarachilar o'z ma'lumotlarini o'zlari yangilay olmaydi,
ma'muriyatda esa qaysi do'kon va aksiyalar qiziqish uyg'otayotgani haqida aniq ma'lumot yo'q.

## 2. Maqsad va muvaffaqiyat mezonlari
TZ dagi maqsad: majmuaning raqamli vitrinasi va navigatsiyasi, xaridorni kerakli do'konga
yo'naltirish, aksiyalardan xabardor qilish, ijarachilarga kontentni boshqarish, ma'muriyat uchun analitika.

KPI (TZ): qidiruv → kartochka ochish; kartochka → aloqa bosish; aksiya ko'rishlar; QR orqali kirish;
kontenti to'liq do'konlar ulushi; xaritadagi xatolar soni. Sayt ko'rishlari real tashrif deb hisoblanmaydi.
Qabul mezoni: asosiy ma'lumot 2–3 bosishda ochiladi.

## 3. Foydalanuvchilar (personas)
| Rol | Kim | Asosiy ehtiyoj |
|---|---|---|
| Rejalashtiruvchi tashrif buyuruvchi | Uyda, telefon yoki kompyuterdan | Do'konlar, aksiyalar, ish vaqti, manzilni oldindan bilish |
| Majmua ichidagi tashrif buyuruvchi | Telefon, mobil internet | Do'konni tez topish va xaritada ko'rish |
| Telegram foydalanuvchisi | Saytga kirmasdan botdan foydalanadi | Do'kon topish, aksiyalar, manzil, aloqa |
| Ijarachi (do'kon) | Majmuadagi do'kon xodimi | O'z do'koni ma'lumoti, mahsulot, narx, aksiyani yangilash |
| Kontent-menejer | Majmua marketingi | Do'kon va aksiyalarni boshqarish, ijarachi o'zgarishlarini tasdiqlash |
| Superadmin | Majmua ma'muriyati | Rollar, qavatlar, butun tizim |
| Analitik | Marketing / direktor | Hisobotlar: kun/hafta/oy |

## 4. Asosiy foydalanish ssenariylari (user stories)
- Men tashrif buyuruvchi sifatida "Oyoq kiyim" kategoriyasini tanlab, do'konlar ro'yxatini ko'rmoqchiman.
- Men tashrif buyuruvchi sifatida do'konni bosganda xaritada uning qavati va joyini rang bilan ajratilgan holda ko'rmoqchiman.
- Men tashrif buyuruvchi sifatida do'kon nomini lotin yoki kirill harfida yozsam ham topilishini xohlayman.
- Men tashrif buyuruvchi sifatida do'konga qo'ng'iroq qilish yoki Telegramiga o'tish imkoniga ega bo'lmoqchiman.
- Men tashrif buyuruvchi sifatida faqat amaldagi aksiyalarni, qaysi do'konga tegishli ekani bilan ko'rmoqchiman.
- Men Telegram foydalanuvchisi sifatida botda do'konni topib, "Xaritada ko'rish" tugmasi orqali uning joyini ochmoqchiman.
- Men ijarachi sifatida bot yoki kabinet orqali mahsulot, narx va aksiyani qo'shmoqchiman; ular admin tasdiqlagandan keyin chiqadi.
- Men kontent-menejer sifatida ijarachi o'zgarishini tasdiqlash yoki rad etishni va o'zgarishlar tarixini ko'rishni xohlayman.
- Men analitik sifatida qaysi qidiruvlar va qaysi do'kon kartochkalari ko'proq ochilayotganini haftalik ko'rmoqchiman.

## 5. Funksional talablar
Muhimlik: Must = MVP (TZ 3-bo'lim); Should = muddat yetsa; Could = keyingi bosqich (TZ 9-bo'lim).

| ID | Talab | Muhimlik | Manba |
|---|---|---|---|
| F1 | Bosh sahifa: banner/hero (dron video joyi), ish vaqti, manzil, aloqa, do'kon qidiruvi, aksiyalar | Must | TZ 3 |
| F2 | Do'konlar katalogi: nom, kategoriya, qavat, kalit so'z bo'yicha filtr; natija xaritaga bog'langan | Must | TZ 3 |
| F3 | Qidiruv: o'zbek lotin va kirill, rus tilida | Must | TZ 6 |
| F4 | Interaktiv xarita: qavat tanlash, SVG zonalar (`store_id` bilan), do'konni ranglab ajratish, masshtab; mobilda to'g'ri ishlaydi | Must | TZ 3, 6 |
| F5 | Do'kon kartochkasi: foto, tavsif, tovar turlari, qavat, ish vaqti, telefon, Telegram, xaritadagi joy | Must | TZ 2, 3 |
| F6 | Aksiyalar: muddat, shart, do'kon, banner; muddat o'tsa avtomatik nofaol | Must | TZ 3 |
| F7 | Telegram bot: til, do'kon/kategoriya qidirish, aksiyalar, manzil/ish vaqti, aloqa, "Xaritada ko'rish" (sayt mobil sahifasi); sayt bilan bitta baza | Must | TZ 3, 4 |
| F8 | Ijarachi rejimi (bot va/yoki kabinet): faqat o'z do'koni; mahsulot, narx, mavjudlik, aksiya qo'shish/tahrirlash | Must | TZ 4, 5 |
| F9 | Moderatsiya: ijarachi o'zgarishi admin tasdig'idan keyin chiqadi; tasdiqlanmagan ma'lumot ommaga chiqmaydi | Must | TZ 5 |
| F10 | Admin panel: do'konlar, qavatlar, xarita zonalari, kategoriyalar, aksiyalar, rollar (superadmin, kontent-menejer, ijarachi, analitik) | Must | TZ 3, 5 |
| F11 | O'zgarishlar jurnali (audit log) | Must | TZ 3, 7 |
| F12 | Analitika: sayt tashriflari, qidiruvlar, kartochka ko'rishlar, aloqa bosishlar; kun/hafta/oy hisobot | Must | TZ 3 |
| F13 | CSV/Excel orqali do'konlarni import qilish | Should | TZ 8 |
| F14 | Adminlar uchun 2FA | Should (**ASSUMPTION**: demo uchun, OPEN_QUESTIONS #19) | TZ 7 |
| F15 | Xaritada do'kongacha marshrut; boshlang'ich nuqtani foydalanuvchi tanlaydi (kirish yoki boshqa do'kon) (**ASSUMPTION**) | Should (dasturchi qarori, #18) | Brainstorm 03 |
| F15a | QR orqali "Siz shu yerdasiz" boshlang'ich nuqtasi | Could (2-bosqich) | TZ 9 |
| F16 | Telegram Mini App, tovar katalogi, tadbirlar taqvimi, fikr-mulohaza, ijarachi analitikasi | Could (2-bosqich) | TZ 9 |
| F17 | Buyurtma/bron, onlayn to'lov (Click/Payme va boshqalar), yetkazib berish, loyalty, CRM/POS | Could (3-bosqich) | TZ 9 |

## 6. Nofunksional talablar
- **Responsive:** 360 px dan boshlab, asosiy brauzerlar; mobile-first.
- **Tillar:** o'zbek va rus, interfeysda til almashtirish.
- **Dizayn:** zamonaviy, minimalistik, premium, chalg'itmaydigan.
- **Tezlik:** mobil Lighthouse Performance ≥ 80; rasmlarni siqish, lazy loading; mobil internetda yengil sahifalar.
- **SEO:** serverda render, sitemap, meta teglar, strukturalangan ma'lumot.
- **Accessibility:** klaviatura va ekran o'qigich uchun asosiy qulayliklar.
- **Xavfsizlik:** HTTPS, rolga asoslangan kirish, audit jurnali, rate limiting, kiritilgan ma'lumotni tekshirish, Mini App/bot avtorizatsiyasini serverda tekshirish.
- **Shaxsiy ma'lumot:** telefon va Telegram ID faqat zarur bo'lsa; rozilik va maxfiylik siyosati. Xaridordan majburiy ro'yxatdan o'tish talab qilinmaydi.
- **Ishonchlilik:** 99.5% mavjudlik, kunlik backup, xatolar monitoringi (**ASSUMPTION**: portfolio demo uchun DEPLOY.md da reja sifatida, OPEN_QUESTIONS #19).
- **Egalik:** domen, kod, repo, baza buyurtmachiga tegishli.

## 7. Doiradan tashqari (Out of scope, MVP)
- Marketplace, buyurtma, onlayn to'lov, yetkazib berish (TZ: 3-bosqich).
- QR navigatsiya (TZ: 2-bosqich). Marshrutning o'zi Should sifatida MVP da, muddat yetsa (F15).
- Telegram Mini App (2-bosqich); MVP da xarita sayt mobil sahifasida ochiladi.
- Ingliz tili. Haqiqiy suratga olish (demo uchun stock media).

## 8. Ekranlar / sahifalar ro'yxati
**Sayt:** Bosh sahifa · Do'konlar (filtr, qidiruv) · Do'kon kartochkasi · Xarita (qavatlar) · Aksiyalar · Aksiya sahifasi · Biz haqimizda / manzil / aloqa · Maxfiylik siyosati.
**Admin panel:** Kirish · Do'konlar · Kategoriyalar · Qavatlar va zonalar · Aksiyalar · Moderatsiya navbati · Foydalanuvchilar va rollar · Audit jurnali · Analitika · Import.
**Telegram bot:** Do'kon topish · Qavatlar xaritasi · Aksiyalar · Biz haqimizda · Manzil/ish vaqti · Bog'lanish · Til · Ijarachi rejimi.

## 9. Texnik yo'nalish (Faza 3 da to'ldiriladi)
TZ taklif qiladi: Next.js/React, REST/GraphQL API, PostgreSQL, ob'ektli media saqlash, Telegram Bot API (webhook).
Bular Research va Planning fazalarida tekshiriladi. Batafsil: `ARCHITECTURE.md`, `decisions.md`.

## 10. Xavf va taxminlar
| Xavf | Ta'siri | Yumshatish |
|---|---|---|
| TZ muddati 8–13 hafta, intensiv muddati 1–2 hafta | Hamma narsa sig'maydi | TZ tavsiyasi: pilot (1 qavat, 10–15 do'kon); Should bandlar kesilishi mumkin |
| Qavat rejalari yo'q | Xarita demo darajasida | O'ylab topilgan qavat rejasi SVG, keyin haqiqiysi bilan almashtiriladi |
| Lotin/kirill qidiruvi | Foydalanuvchi topa olmasligi | Transliteratsiya va testlar (TZ 8) |
| TZ "dastlabki" | Talablar o'zgarishi | O'zgarishlar OPEN_QUESTIONS va decisions.md da |

Asosiy taxminlar (**ASSUMPTION**): demo ma'lumot (1 qavat pilot, 10–15 do'kon); stock media; «Poytaxt» nomi
o'ylab topilgan deb olinadi (#20); 2FA va CSV import "Should"; ishonchlilik talablari reja sifatida (#19).

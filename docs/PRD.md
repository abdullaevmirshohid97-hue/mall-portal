# PRD — Product Requirements Document

> Faza 1 da birinchi versiya (nima va nega), Faza 3 da batafsil versiya.
> Stakeholder hal qilishi kerak bo'lgan savollar → `OPEN_QUESTIONS.md`. Taxminlar **ASSUMPTION** deb belgilanadi.

- **Versiya:** 0.7 · **Sana:** 2026-12-21 (F45 joyi, F22 to'lov usullari 2026-12-21) · **Holat:** draft (v0.6 2026-12-14: tovar rasmlari, ombor jurnali, kassa, KPI, mijoz xaridlari, do'kon rollari: F38–F45; dizayn v3; savollar #45–#55)
- **Loyiha:** «Poytaxt» savdo majmuasi (Toshkent) uchun raqamli portal (`projects/mall-portal`)
- **Manbalar:** 3 ta ovozli xabar, buyurtmachining TZ v1.0 (`projects/mall-portal/inputs/04-texnik-topshiriq.md`), `docs/brainstorm/01–04`, dasturchi javoblari 2026-12-14 (`ai-log/sessions/2026-12-14.md`)

> v0.4 dan farqi (2026-12-14, dasturchi): (1) **Ekranlar va kiosklar** — majmuadagi barcha katta ekran va
> kiosklarda aksiya reklamalari (video, rasm) doimiy aylanadi; ularni superadmin panelidagi marketing bo'limi
> joylaydi (F34). (2) **Kiosk** — mijoz reklamani ko'radi, kioskda do'konni tanlaydi, xaritada yo'l ko'rsatiladi va
> QR kod orqali yo'l telefonda (sayt yoki bot) davom etadi (F35). (3) Har reklama va aksiya do'konga bog'langan:
> qavat va do'kon raqami ko'rinadi, "Yo'lni ko'rsatish" (F36). (4) Marshrut Should → **Must** (F15). (5) Dizayn:
> premium, "wow" birinchi taassurot, shaffof oyna (glass) elementlari, harakat — g'alati ranglarsiz (F37).
> Platforma (React Native yoki web) — #39 da tavsiya bilan.

> v0.3 dan farqi (2026-12-14, dasturchi javoblari): (1) har do'kon onlayn to'lovga va kassaga **o'z kalitlari**
> bilan ulanadi — pul to'g'ridan-to'g'ri do'konga, split kerak emas; har to'lovga avtomatik fiskal chek (F22, F30).
> (2) Avval do'kondan olib ketish; yetkazib berish quriladi, lekin superadmin har do'kon uchun yoqadi va jarayon
> bosqichlarini belgilaydi (F23). (3) Reyting va sharh faqat xarid qilganlardan (F25). (4) Qaytarish: markaz
> minimal qoidasi + do'kon qo'shimchalari (F24). (5) Kontent: do'kon ham, markaz ham; superadmin har do'kon
> ruxsatlarini (analitikagacha) belgilaydi (F29). (6) Ikki reliz: R1 katalog, xarita, QR, bot, sayt; R2 to'lov,
> buyurtma, qaytarish, savdo jurnali (STAGES.md).

> v0.2 dan farqi (2026-12-14, dasturchi javoblari): (1) qavatlar soni cheklanmagan — pilot 1-qavat
> 10–15 do'kon bilan boshlanadi, keyin qolgan qavatlar (5–10 bo'lishi mumkin); xarita admin
> **xarita muharriri** orqali universal to'ldiriladi (qat'iy talab). (2) **Savdo moduli**: har do'kon
> **sotuvchi**, markaz **nazoratchi** (barcha savdo analitikasini ko'radi); do'kon o'z katalogini rasmlar
> bilan yuritadi, tovarga chegirma va aksiya qiladi; onlayn to'lov (Uzcard, Humo birinchi; Visa,
> Mastercard, Apple Pay, Google Pay, Click, Payme, UzQR) **yuristlar tekshiruvidan keyin** ishga tushadi;
> qaytarish sababi bilan; do'kon reytingi; do'konning savdo jurnali. (3) TZ 12-bo'lim tavsiyalari Must ga
> o'tdi: QR nuqtalar va har QR analitikasi, kartochka standarti va kontent mas'uli, Instagram/Google/Yandex
> bilan bog'lash, ixtiyoriy promokod. (4) Interfeys 3 variantda: lotin, kirill, rus.
> TZ da savdo moduli 3-bosqich edi — bu **doira kengayishi**, muddatga ta'siri #28 da.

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
| Onlayn xaridor (mijoz) | Saytda ro'yxatdan o'tadi, saytda yoki botda tovar tanlaydi | Katalog, narx, chegirma, xavfsiz to'lov, qaytarish, do'kon reytingi |
| Ijarachi (do'kon) — **sotuvchi** | Majmuadagi do'kon egasi yoki xodimi | O'z do'koni ma'lumoti, katalog (rasmlar bilan), narx, chegirma, aksiya, promokod; o'z savdo jurnali; qaytarishlarni ko'rib chiqish |
| Kontent-menejer | Majmua marketingi | Do'kon va aksiyalarni boshqarish, ijarachi o'zgarishlarini tasdiqlash; kontent mas'ullarini nazorat |
| Superadmin — markaz, **nazoratchi** | Majmua ma'muriyati | Rollar, qavatlar va xarita muharriri, butun tizim; barcha do'konlar savdosini ko'rish |
| Analitik | Marketing / direktor | Hisobotlar: kun/hafta/oy, QR nuqtalar, savdo |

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
- Men superadmin sifatida yangi qavat qo'shib, unga do'kon zonalarini chizib, har zonani do'konga bog'lab, nashr qilmoqchiman — dasturchisiz.
- Men tashrif buyuruvchi sifatida lift yonidagi QR ni skanerlab, botga yoki saytga o'tib, "Siz shu yerdasiz" nuqtasidan do'konga yo'l olmoqchiman.
- Men xaridor sifatida do'kon katalogidan tovar tanlab, Uzcard/Humo yoki boshqa usul bilan to'lab, promokod qo'llamoqchiman.
- Men xaridor sifatida tovar mos kelmasa (yoqmadi, o'lcham, nuqson) sababini yozib qaytarish so'rovini yubormoqchiman.
- Men xaridor sifatida do'kon reytingi va sharhlarini ko'rib tanlamoqchiman.
- Men ijarachi sifatida savdo jurnalimda qaysi tovar qachon va qanchaga sotilganini, qaysi to'lov usuli va promokod bilan, ko'rmoqchiman.
- Men markaz sifatida qaysi do'kon qancha savdo qilayotganini va qaytarishlar ulushini ko'rmoqchiman.

## 5. Funksional talablar
Muhimlik: Must = MVP (TZ 3-bo'lim); Should = muddat yetsa; Could = keyingi bosqich (TZ 9-bo'lim).

| ID | Talab | Muhimlik | Manba |
|---|---|---|---|
| F1 | Bosh sahifa: banner/hero (dron video joyi), ish vaqti, manzil, aloqa, do'kon qidiruvi, aksiyalar | Must | TZ 3 |
| F2 | Do'konlar katalogi: nom, kategoriya, qavat, kalit so'z bo'yicha filtr; natija xaritaga bog'langan | Must | TZ 3 |
| F3 | Qidiruv: o'zbek lotin va kirill, rus tilida | Must | TZ 6 |
| F4 | Interaktiv xarita: qavat tanlash (qavatlar soni cheklanmagan), SVG zonalar (`store_id` bilan), do'konni ranglab ajratish, masshtab; mobilda to'g'ri ishlaydi; ma'lumot bazadan (F18), qotib qolgan shablon emas | Must | TZ 3, 6; dasturchi 2026-12-14 |
| F5 | Do'kon kartochkasi: foto, tavsif, tovar turlari, qavat, ish vaqti, telefon, Telegram, xaritadagi joy | Must | TZ 2, 3 |
| F6 | Aksiyalar: muddat, shart, do'kon, banner; muddat o'tsa avtomatik nofaol | Must | TZ 3 |
| F7 | Telegram bot: til, do'kon/kategoriya qidirish, aksiyalar, manzil/ish vaqti, aloqa, "Xaritada ko'rish" (sayt mobil sahifasi); sayt bilan bitta baza | Must | TZ 3, 4 |
| F8 | Ijarachi rejimi (bot va/yoki kabinet): faqat o'z do'koni; mahsulot, narx, mavjudlik, aksiya qo'shish/tahrirlash | Must | TZ 4, 5 |
| F9 | Moderatsiya: ijarachi o'zgarishi admin tasdig'idan keyin chiqadi; tasdiqlanmagan ma'lumot ommaga chiqmaydi | Must | TZ 5 |
| F10 | Admin panel: do'konlar, qavatlar, xarita zonalari, kategoriyalar, aksiyalar, rollar (superadmin, kontent-menejer, ijarachi, analitik) | Must | TZ 3, 5 |
| F11 | O'zgarishlar jurnali (audit log) | Must | TZ 3, 7 |
| F12 | Analitika: sayt tashriflari, qidiruvlar, kartochka ko'rishlar, aloqa bosishlar; kun/hafta/oy hisobot | Must | TZ 3 |
| F13 | CSV/Excel orqali do'konlarni import qilish | Should | TZ 8 |
| F14 | 2FA: adminlar uchun majburiy; ijarachi (to'lov va savdo ma'lumoti bor) uchun ham tavsiya | Must (decisions 2026-12-13) | TZ 7 |
| F15 | Xaritada do'kongacha marshrut: boshlang'ich nuqta — kiosk, QR nuqta, kirish yoki boshqa do'kon; qavatlar orasida lift/eskalator orqali; qadamlar ro'yxati va taxminiy vaqt; telefonda (sayt va bot) ham ishlaydi | **Must** (dasturchi 2026-12-14; avval Should, #18) | Brainstorm 03; dasturchi 2026-12-14 |
| F15a | QR orqali "Siz shu yerdasiz" boshlang'ich nuqtasi (QR nuqta xarita muharririda zona sifatida) | Should (v0.2 da Could edi) | TZ 9, 12 |
| F16 | Telegram Mini App, tadbirlar taqvimi, fikr-mulohaza | Could (2-bosqich) | TZ 9 |
| F17 | ~~Buyurtma/bron, onlayn to'lov, yetkazib berish, loyalty, CRM/POS — Could~~ → F21–F26 ga bo'lindi; loyalty va CRM/POS Could (3-bosqich) qoladi | — | TZ 9 |
| F18 | **Xarita muharriri** (admin): qavat qo'shish/o'chirish/tartiblash; qavat rejasini fon sifatida yuklash; do'kon, bo'sh joy, xizmat, kirish, lift/eskalator, QR nuqta zonalarini chizish va tahrirlash; zonani `store_id` ga bog'lash; tekshiruv (bog'lanmagan zona, ustma-ust tushish); qoralama → nashr, versiyalar | Must (**qat'iy**) | dasturchi 2026-12-14 |
| F19 | QR nuqtalar: kirish, lift, eskalator yonida; har QR o'z kodi (`?src=qr-…`, bot uchun `/start qr-…`); bir QR → bot yoki sayt tanlovi; har QR uchun alohida analitika | Must | TZ 12; dasturchi 2026-12-14 |
| F20 | Kartochka standarti (majburiy maydonlar, rasm talablari, 3 tilda tavsif, aksiya sharti), to'liqlik foizi; kontentni do'kon egasi va/yoki markaz yuritadi (F29); 30 kundan eski kontentga eslatma | Must | TZ 12; dasturchi 2026-12-14 (#30) |
| F21 | Do'kon katalogi (ijarachi o'zi yuritadi): tovar, rasmlar, narx, o'lcham/variant, qoldiq, tovarga chegirma va aksiya (do'kon o'zi qo'yadi), MXIK kod (fiskal chek uchun); moderatsiya F9 bo'yicha | Must (R1) | dasturchi 2026-12-14; TZ 9 (2-bosqich edi) |
| F22 | Onlayn to'lov: har do'kon **o'z merchant hisobi va kalitlari** bilan ulanadi (to'lov usullari, dasturchi 2026-12-21: **Click, Payme, Uzcard, Humo, Visa, Mastercard**; kassada naqd ham. Payme rasmiy hujjati faqat Uzcard va Humo ni aytadi, shuning uchun Visa/Mastercard uchun uchinchi adapter — **ASSUMPTION** ATMOS, #89; Apple/Google Pay, UzQR — keyin). Pul to'g'ridan-to'g'ri do'konga tushadi, platforma pulni ushlamaydi; kalitlar shifrlangan; karta ma'lumoti bizda saqlanmaydi. Huquqiy xulosani buyurtmachi tomoni beradi; superadmin yoqadi/o'chiradi | Must (R2) | dasturchi 2026-12-14 (#24, #25); TZ 9 |
| F23 | Buyurtma: savat (bir do'kon — bir buyurtma), buyurtma holati, chek. Avval **do'kondan olib ketish**; yetkazib berish ham quriladi, lekin o'chirilgan. Superadmin har do'kon uchun qaysi usul mumkinligini va jarayon bosqichlarini (holatlar ketma-ketligi) belgilaydi | Must (R2) | dasturchi 2026-12-14 (#27) |
| F24 | Qaytarish: sabab (yoqmadi, o'lcham to'g'ri kelmadi, nuqson, boshqa) + tavsif + rasm; do'kon ko'rib chiqadi; pul do'konning to'lov hisobi orqali qaytariladi. Qoida: markaz yagona minimal qoidani belgilaydi, do'kon uni kengaytiradi va o'z qo'shimchalarini qo'shadi | Must (R2) | dasturchi 2026-12-14 (#29) |
| F25 | Do'kon reytingi va sharhlar: faqat shu do'kondan xarid qilgan xaridor baho qo'yadi va sharh yozadi (**ASSUMPTION**: sharh moderatsiyadan o'tadi, do'kon javob yozadi) | Must (R2) | dasturchi 2026-12-14 (#26) |
| F26 | Savdo jurnali: ijarachi — faqat o'z savdosi (vaqt, tovar, soni, summa, to'lov usuli, promokod, kanal, qaytarish), CSV/Excel eksport; markaz — barcha do'konlar savdosi, qaytarishlar ulushi, reyting | Must | dasturchi 2026-12-14 |
| F27 | Promokod (ixtiyoriy): do'kon yoki markaz yaratadi; muddat, limit; onlayn to'lovda yoki kassada (ijarachi kabinet/botda belgilaydi) ishlatiladi; aksiya → savdo bog'lanishi analitikada | Must | TZ 12 |
| F29 | Do'kon ruxsatlari (superadmin): har do'kon uchun nimani tahrirlashi va ko'rishi mumkin — ma'lumot, katalog, aksiya, promokod, to'lov, olib ketish/yetkazish, savdo jurnali, analitika; kontentni faqat do'kon, faqat markaz yoki ikkalasi yuritadi | Must (R1) | dasturchi 2026-12-14 (#30) |
| F30 | Avtomatik fiskal chek: har to'langan buyurtmaga do'konning o'z virtual kassasi orqali chek (kassa ID, MXIK, soliq stavkasi); chek havolasi xaridorga ko'rsatiladi (**ASSUMPTION**: "avtomatik kassa ochilish" shu ma'noda, #31) | Must (R2) | dasturchi 2026-12-14; RESEARCH 2.2 |
| F31 | Do'kon to'lov kalitining hayot sikli: har do'kon va provayder uchun **kalit versiyalari** (bittasi faol), **almashtirish** (yangi versiya → test → faollashtirish; eskisi qisqa muddat faqat eski tranzaksiyalar webhookini tekshirish uchun), **bekor qilish** (darhol; shu do'kon to'lovi yangi kalit faollashguncha to'xtaydi), **almashtirish tarixi** (kim, qachon, nima uchun; o'zgarmaydigan jurnal, sir yozilmaydi). Kalit o'zgartirish 2FA qayta tasdig'ini talab qiladi. Tafsilot: ARCHITECTURE.md 5-bo'lim | Must (R2) | dasturchi 2026-12-14 |
| F32 | Uchta alohida kirish nuqtasi: **sayt** (`[domen]`) — mehmonlar va mijozlar; **superadmin paneli** (`admin.[domen]`) — markaz xodimlari; **do'kon kabineti** (`kabinet.[domen]`) — do'kon egalari va xodimlari. Ro'yxatdan o'tish faqat saytda va faqat mijozlar uchun; markaz xodimi va do'kon akkauntlarini faqat superadmin taklif (invite) orqali yaratadi. Katalog, xarita va aksiyalarni ko'rish ro'yxatsiz (**ASSUMPTION**: buyurtma uchun mijoz akkaunti kerak, #37) | Must (R1: 3 kirish nuqtasi; mijoz ro'yxati R2) | dasturchi 2026-12-14 |
| F33 | Do'konning mijozlar bazasi: har do'kon faqat **o'z** mijozlarini ko'radi (shu do'kondan buyurtma qilgan yoki unga obuna bo'lganlar): ism, telefon, buyurtmalar soni va summasi, oxirgi xarid, qaytarishlar, sharhlar; eksport superadmin ruxsati bilan (F29). **Reklama va aksiya xabarlari uchun to'siq yo'q:** ularni saytga tashrif buyurgan, ro'yxatdan o'tgan va majmuaga (sayt yoki bot) obuna bo'lgan hamma ko'radi va oladi; do'konga alohida rozilik talab qilinmaydi. Yuborilgan xabarda obunadan chiqish imkoni bo'ladi. Markaz barcha do'konlar bo'yicha umumiy ko'rinishni ko'radi | Must (R2) | dasturchi 2026-12-14 |
| F28 | Tashqi kanallar: Instagram, Telegram kanal, Google Business, Yandex Kartalar profillariga havola; UTM sxemasi; sitemap va strukturalangan ma'lumot | Must | TZ 6, 12 |
| F34 | **Raqamli ekranlar (digital signage):** majmuadagi barcha ekran, monitor va kiosklarda aksiya reklamalari doimiy aylanadi (video yoki rasm). Superadmin panelidagi marketing bo'limi reklamani yuklaydi, muddatini, qaysi ekranlarda va qaysi tartibda chiqishini belgilaydi (pleylist); o'zgarish barcha ekranlarga avtomatik yetadi; internet uzilsa ekran oxirgi pleylistni ko'rsatishda davom etadi (**ASSUMPTION**). Har reklama do'konga (va ixtiyoriy aksiyaga) bog'langan | Must | dasturchi 2026-12-14 |
| F35 | **Kiosk:** sensorli ekran; yuqorida reklama, pastda "Qayerga borasiz?" — do'kon/brend qidiruvi va tanlash, "Siz shu yerdasiz" (kioskning xaritadagi nuqtasi), xaritada marshrut (F15), taxminiy vaqt; **QR kod** — skanerlansa yo'l telefonda sayt yoki Telegram bot orqali davom etadi (ilova o'rnatish shart emas). Bir necha soniya tegilmasa reklama rejimiga qaytadi | Must | dasturchi 2026-12-14 |
| F36 | Reklama/aksiya → do'kon → yo'l: har reklama va aksiyada do'kon nomi, qavati va do'kon raqami; "Yo'lni ko'rsatish" tugmasi saytda, kioskda va botda; qaysi reklamadan qancha yo'l so'ralgani analitikada (F12) | Must | dasturchi 2026-12-14 |
| F37 | **Premium dizayn tizimi:** birinchi kirishda "wow" taassurot; minimalistik, chalg'itmaydigan; shaffof oyna (glass) panel va tugmalar, nozik harakat (animatsiya), katta sifatli video/foto; g'alati ranglarsiz — cheklangan palitra; sayt, kiosk, ekran va bot Mini App uchun bitta dizayn tizimi. Konsept: `docs/design/concept-v1.html` (tasdiq #40) | Must | dasturchi 2026-12-14; buyurtmachi ovozli xabar 3 |
| F38 | **Yuqori sifatli tovar rasmlari:** do'konchi 2K/4K asl rasmni yuklaydi (**ASSUMPTION**: JPEG/PNG/WebP/HEIC, 30 MB gacha, tovarga 8 tagacha); asl nusxa saqlanadi, telefon, sayt, kiosk va 4K reklama ekrani uchun mos o'lchamdagi WebP/AVIF nusxalar avtomatik tayyorlanadi; tovar sahifasida rasm asosiy o'rinda, to'liq ekran va kattalashtirish (zoom); uzun tomoni 1600 px dan kichik rasm qabul qilinmaydi (dasturchi 2026-12-16, #58; avval faqat "past sifat" ogohlantirishi edi) | Must | dasturchi 2026-12-14 |
| F39 | **Rasmga qarab saralash:** kabinetda tovarlar rasm tasmasi (grid) ko'rinishida; kartani sudrab (drag) tartibini o'zgartirish; saytda ham shu tartib; kategoriya bo'yicha filtr | Must | dasturchi 2026-12-14 |
| F40 | **Ombor jurnali va reviziya (sverka):** har tovar/variant (o'lcham, rang) qoldig'i; har kirim **partiya** (raqami, sanasi, tannarxi) sifatida, ixtiyoriy **donalab seriya raqami** (#53); har o'zgarish o'chirilmaydigan harakat sifatida yoziladi (kirim, sotuv, qaytarish, hisobdan chiqarish, reviziya tuzatishi: kim, qachon, qancha); har dona tovarning yo'li kirimdan sotuvgacha topiladi (masalan, ko'k jinsi 34, seriya 1132AB: kirim sanasi → sotuv vaqti → sotuvchi → chek); sotuv va ombordan ayirish bitta tranzaksiyada, qoldiq minusga tushmaydi, sotuv ikki marta yozilmaydi; reviziya: sanash (skaner yoki qo'lda) → farq → sabab bilan tasdiqlash | Must | dasturchi 2026-12-14 (#47) |
| F41 | **Do'kon kassasi (POS):** sotuvchi tanlanadi (yoki PIN bilan kiradi), tovar skaner/qidiruv/rasm orqali qo'shiladi, to'lov usuli belgilanadi; "To'landi" bosilganda tovar **sotildi** deb yoziladi va ombordan ayriladi (F40), sotuv shu xodimga bog'lanadi. **Kassir tannarx, ustama va foizlarni ko'rmaydi** — faqat sotuv narxi va aksiya chegirmasi; qo'lda chegirma faqat rol ruxsati chegarasida (F44). Ixtiyoriy: mijoz telefoni → xarid uning botiga (F43). Qaytarish/almashtirish shu yerda, chek yo'qolsa telefon, seriya yoki sana bo'yicha topiladi. Fiskal chek F30 bilan ulanadi | Must (reliz #52) | dasturchi 2026-12-14 (#47) |
| F42 | **Xodimlar oyligi va KPI:** do'kon admini har xodimga oylik turini tanlaydi: faqat belgilangan oylik, faqat KPI yoki oylik + KPI; KPI — har sotuvchining o'z foizi, **chegirmadan keyingi to'langan summadan** (ixtiyoriy: kategoriya bo'yicha alohida foiz); do'kon chegirmasi belgilangan oylikni kamaytirmaydi; qaytarishda KPI ayiriladi; **plan va bonus:** oylik sotuv chegarasidan oshsa qat'iy bonus (masalan, 100 mln dan oshsa +X so'm); davr hisoboti va Excel eksport. Oylik ma'lumoti faqat do'kon admini va xodimning o'ziga ko'rinadi | Must (reliz #52) | dasturchi 2026-12-14 (#48) |
| F43 | **Mijozning xaridlar tarixi (bot va sayt):** kassada mijoz aniqlansa (#54), har xarid rasmi bilan mijozning botida va profilida saqlanadi: do'kon, tovar, variant, seriya, sana, narx, chek; qaytarish muddati va "Qaytarish / almashtirish" tugmasi do'kon qoidasi bo'yicha (F24); chek yo'qolsa ham xarid isbotlanadi | Must (reliz #52) | dasturchi 2026-12-14 |
| F44 | **Do'kon xodimlari va rollari (RBAC):** do'kon egasi o'z xodimlarini qo'shadi (faqat o'z do'koniga), rol beradi (omborchi, sotuvchi, kassir, menejer va o'zi yaratgan rollar) va har rol uchun ruxsatlarni yoqadi/o'chiradi: sotish, chegirma chegarasi, narx o'zgartirish, tannarx/daromad ko'rish, kirim, reviziya, qaytarish, hisobotlar, oyliklar. Superadmin faqat do'kon egasini taklif qiladi (F32 ga aniqlik) | Must | dasturchi 2026-12-14 (#49) |
| F45 | **Mijozning gift kartasi:** mijoz kassada o'z kartasi (raqam yoki QR) bilan aniqlanadi; karta mijoz akkauntiga bog'lanadi va xaridlar F43 bo'yicha uning tarixiga tushadi (**ASSUMPTION**: markaz chiqaradi, barcha do'konlarda ishlaydi; pul balansi — #55) | Must (R3 Stage 16 taklifi; #55 ochiq) | dasturchi 2026-12-14 (#54) |
| F46 | **Desktop ilova (xodimlar uchun):** do'kon kabineti va superadmin paneli kompyuterga o'rnatiladigan ilova sifatida ham ishlaydi; har kim o'z login-paroli bilan kiradi va faqat o'z roli ko'radigan joyga tushadi. Ma'lumot va rasmlar kompyuterda saqlanadi: bir marta sinxron bo'ladi, keyin faqat o'zgargani yuklanadi; internet qisqa uzilsa ham ishlayveradi, ulanganda sinxron bo'ladi. Katta rasmlar har safar internetdan yuklanmaydi (dasturchi 2026-12-14). Texnologiya — **taklif** (Tauri 2, #59); "faqat desktop versiyada" ma'nosi — #60; offline sotuv qoidasi — #62 | Should | dasturchi 2026-12-14 |
| F47 | **Kiosk ilovasi (qulflangan):** kiosk to'liq ekranda ochiladi va foydalanuvchi ilovadan chiqa olmaydi; katalog, rasmlar, reklama rasm va videolari kioskning o'z xotirasiga oldindan yuklanadi, shuning uchun rasmdan rasmga o'tish va reklama aylanishi internetga bog'liq emas. Rasm yoki tovar ustiga bosilsa to'liq ekranda katta ochiladi (kabinetdagidek: surish, ikki barmoq bilan kattalashtirish). F34, F35 ni kengaytiradi (dasturchi 2026-12-14). Qurilma OS — #61 | Must | dasturchi 2026-12-14 |
| F48 | **Bo'limlar va rollar konstruktori:** superadmin kod yozmasdan yangi bo'lim/rol ochadi (menejer, marketing, sotuv va h.k.), unga qaysi bo'limlarni ko'rish/tahrirlash ruxsatini belgilab beradi va xodimlarni biriktiradi. Do'kon egasi o'z do'koni ichida xuddi shunday ishlaydi (F44 bilan bitta mexanizm). F29 ruxsatlar matritsasini kengaytiradi (dasturchi 2026-12-14) | Must | dasturchi 2026-12-14 |
| F49 | **Reklama pleylist shablonlari (marketing):** marketing bo'limi o'zi ketma-ketlik tuzadi: qaysi rasm/video qaysidan keyin chiqadi, har birining davomiyligi, fon (rasm yoki video orqa fon), aksiya qachondan qachongacha ko'rinadi, kun vaqti bo'yicha jadval; tayyor shablonlar saqlanadi va ekranlar guruhiga biriktiriladi. Ekran shu tartibdan chiqmaydi; keyingi element oldindan yuklab qo'yiladi, shuning uchun almashishda qotish bo'lmaydi. F34 ni kengaytiradi (dasturchi 2026-12-14) | Must | dasturchi 2026-12-14 |
| F50 | Kategoriya bo'yicha qavatlar: kategoriya tanlansa, u qaysi qavatlarda va har qavatda nechta do'kon borligi ko'rsatiladi; qavat bosilsa xaritada shu do'konlar ajratiladi | Must | buyurtmachi 2026-12-15 |
| F51 | Xaritada do'konni bosganda panel: do'kon ichki rasmlari (galereya), tovarlar, ish vaqti, aloqa, "Yo'lni ko'rsatish" | Must | buyurtmachi 2026-12-15 |

## 6. Nofunksional talablar
- **Responsive:** 360 px dan boshlab, asosiy brauzerlar; mobile-first.
- **Tillar:** interfeys 3 variantda — o'zbek lotin, o'zbek kirill, rus (dasturchi 2026-12-13; kirill tarjimasi #22).
- **To'lov xavfsizligi:** karta ma'lumoti faqat to'lov tashkiloti sahifasida kiritiladi; bizda faqat tranzaksiya ID va holat; webhook imzosi serverda tekshiriladi; summa serverda hisoblanadi (brauzerga ishonilmaydi).
- **Ijarachi izolyatsiyasi:** do'kon faqat o'z katalogi, buyurtmalari, savdo jurnali va qaytarishlarini ko'radi (F29 ruxsatlari doirasida); markaz hammasini ko'radi. Ruxsat har amalda serverda qayta tekshiriladi va bekor qilinsa keyingi so'rov darhol rad etiladi; har so'rov `store_id` bilan cheklanadi; PostgreSQL RLS ikkinchi himoya qatlami; botda baza paroli yo'q (faqat ichki API); audit log o'zgartirishdan himoyalangan (dasturchi 2026-12-14; ARCHITECTURE 5.0, S19–S27).
- **Do'kon to'lov kalitlari:** bazada shifrlangan, faqat serverda ochiladi; logga va brauzerga chiqmaydi; kalitni faqat ruxsati bor foydalanuvchi 2FA qayta tasdig'i bilan o'zgartiradi; versiya, bekor qilish va almashtirish tarixi F31 bo'yicha. Xavfsizlik tekshiruv ro'yxati: ARCHITECTURE.md 5-bo'lim.
- **Dizayn:** zamonaviy, minimalistik, premium, chalg'itmaydigan; birinchi kirishda "wow" (F37). Harakat `prefers-reduced-motion` ni hurmat qiladi; glass effekti matn o'qilishini buzmaydi (kontrast WCAG AA).
- **Tezlik:** mobil Lighthouse Performance ≥ 80; rasmlarni siqish, lazy loading; mobil internetda yengil sahifalar.
- **Javob tezligi (dasturchi 2026-12-14):** teginish, surish, rasm almashishi kabi lokal harakatga javob ≤ 20 ms (bitta kadr, 60 Hz da 16.7 ms); serverga boradigan amal ≤ 1 s, kutish paytida natija darhol ekranda ko'rsatiladi (optimistic UI). O'lchov: brauzer Event Timing va Playwright touch testi. Halol eslatma: 30–50 MB asl rasm ekranda dekod qilinmaydi — ekran o'lchamidagi WebP nusxa ochiladi (asl nusxani dekod qilish har qanday qurilmada sekin); kiosk va desktopda nusxalar lokal diskda turadi.
- **Yuklamaga chidamlilik:** ilova oldida reverse proxy (so'rov chegarasi, statik `/media`) va CDN/DDoS himoyasi; ilova ichida har foydalanuvchiga rate limit; og'ir ish (rasm qayta ishlash) navbat va chegara bilan, server yiqilmaydi, ortiqchasiga "band" javobi qaytadi.
- **SEO:** serverda render, sitemap, meta teglar, strukturalangan ma'lumot.
- **Accessibility:** klaviatura va ekran o'qigich uchun asosiy qulayliklar.
- **Xavfsizlik:** HTTPS, rolga asoslangan kirish, audit jurnali, rate limiting, kiritilgan ma'lumotni tekshirish, Mini App/bot avtorizatsiyasini serverda tekshirish.
- **Shaxsiy ma'lumot:** telefon va Telegram ID faqat zarur bo'lsa; rozilik va maxfiylik siyosati. Do'kon faqat o'z mijozlarini ko'radi (F33); reklama va aksiyalar hamma uchun ochiq (F33); serverlar joylashuvi talabi buyurtmachi yuristlari bilan tekshiriladi (#36). Xaridordan majburiy ro'yxatdan o'tish talab qilinmaydi.
- **Ishonchlilik:** 99.5% mavjudlik, kunlik backup, xatolar monitoringi (**ASSUMPTION**: portfolio demo uchun DEPLOY.md da reja sifatida, OPEN_QUESTIONS #19).
- **Egalik:** domen, kod, repo, baza buyurtmachiga tegishli.

## 7. Doiradan tashqari (Out of scope, MVP)
- ~~Marketplace, buyurtma, onlayn to'lov~~ — v0.3 da doiraga kirdi (F21–F26, R2); yetkazib berish quriladi, lekin superadmin yoqmaguncha o'chiq (F23).
- Loyalty dasturi, tashqi CRM integratsiyasi (TZ: 3-bosqich). ~~POS~~ — o'z kassamiz F41 sifatida doiraga kirdi (dasturchi 2026-12-14).
- Telegram Mini App (2-bosqich); xarita sayt mobil sahifasida ochiladi.
- Ingliz tili. Haqiqiy suratga olish (demo uchun stock media).

## 8. Ekranlar / sahifalar ro'yxati
**Sayt (`[domen]`):** Kirish / ro'yxatdan o'tish (faqat mijoz) · Bosh sahifa · Do'konlar (filtr, qidiruv) · Do'kon sahifasi (haqida, katalog, aksiyalar, reyting, aloqa) · Tovar · Savat va to'lov · Buyurtmalarim va qaytarish · Xarita (qavatlar, yo'l) · QR sahifasi · Aksiyalar · Xizmatlar va parking · Biz haqimizda / aloqa · Maxfiylik siyosati va oferta.
**Do'kon kabineti (`kabinet.[domen]`):** Kirish (taklif orqali) · Bosh panel · Do'kon ma'lumotlari (standart, to'liqlik %) · Katalog · Aksiya va promokod · Buyurtmalar · Qaytarishlar · Savdo jurnali · Reyting va sharhlar · Mijozlar bazasi · Statistika.
**Superadmin paneli (`admin.[domen]`):** Kirish (2FA, taklif orqali) · Do'konlar · Kategoriyalar · Xarita muharriri · QR nuqtalar · Aksiyalar va promokod · Moderatsiya navbati (kontent, sharhlar) · To'lovlar va savdo (barcha do'konlar) · Kontent yangiligi va mas'ullar · Tashqi profillar · Foydalanuvchilar va rollar · Audit jurnali · Analitika · Import · Monitoring.
**Telegram bot:** Do'kon topish · Qavatlar xaritasi · Aksiyalar · Promokodlarim · Biz haqimizda · Manzil/ish vaqti · Bog'lanish · Til · Saytni ochish · Ijarachi rejimi. QR orqali kirganda "Siz shu yerdasiz".
**Vizual maket:** https://claude.ai/artifact/YDTPR1puncCV5bxwBv4AsQ (3-variant).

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
| Savdo moduli qo'shildi (katalog, to'lov, qaytarish, reyting, jurnal) | 2 haftalik muddatga sig'maydi | Ikki relizga bo'lish taklifi (#28) |
| To'lov huquqiy tasdig'i kechikadi | Savdo ishga tushmaydi | To'lov "yoqish/o'chirish" sozlamasi orqasida quriladi; test muhitida (sandbox) tekshiriladi; tasdiqdan keyin yoqiladi |
| Har do'kon o'z merchant hisobi bilan ulanadi | Har do'kon alohida shartnoma va sozlash; kalit sizib chiqishi | Provayder adapteri; kalitlar shifrlangan; ulanish holati admin panelda; sandbox test (#32) |
| Fiskal chek (MXIK, virtual kassa) noto'g'ri sozlansa | To'lov xato bilan tugaydi (RESEARCH 2.2) | Katalogda MXIK majburiy; to'lovni yoqishdan oldin test xarid |

Asosiy taxminlar (**ASSUMPTION**): demo ma'lumot (pilot: 1-qavat, 10–15 do'kon; tizim cheksiz qavatga tayyor); stock media; «Poytaxt» nomi
o'ylab topilgan deb olinadi (#20); CSV import "Should"; "avtomatik kassa" = avtomatik fiskal chek (#31); R2 da Payme va Click birinchi (#32).

# Bilim bo'shliqlari jurnali (Learning log)

> AI siz so'ramagan texnik qaror qilganda yoki siz bilmagan narsa chiqqanda shu yerga yozadi.
> Bu fayl portfoliongizning eng qimmatli qismi: u nimani **o'rganganingizni** ko'rsatadi.
> `savol` buyrug'i bilan `needs review` mavzulari bo'yicha o'zingizni tekshiring.

<!-- Format:
## YYYY-MM-DD — <Mavzu> (masalan: SQLite va PostgreSQL)
- **Faza / stage:**
- **Qaror / vaziyat:** nima bo'ldi
- **Nega:** oddiy tilda tushuntirish
- **Muqobil:** nima tanlanmadi va qachon u yaxshiroq bo'lardi
- **Tekshiruv savoli:** ...
- **Holat:** needs review | understood
-->

## 2026-12-13 — MVP va funksiyalarni prioritetlash (MoSCoW)
- **Faza / stage:** 1 (Brainstorm)
- **Qaror / vaziyat:** Funksiyalar Must / Should / Could ga bo'lindi va build tartibi tuzildi: sayt asosi → xarita → admin → aksiyalar → bot (do'kon) → bot (xaridor) → to'lov → marshrut.
- **Nega:** MVP (Minimum Viable Product) eng kichik, lekin foydali va ko'rsatsa bo'ladigan versiya. Tartib **bog'liqlik** bo'yicha tuziladi: bot do'konlar admin orqali qo'shilmaguncha ishlamaydi, shuning uchun admin oldin. Eng xavfli va hech narsa bog'liq bo'lmagan qism (marshrut) oxirida, muddat yetmasa uni kesish oson.
- **Muqobil:** Eng qiziq yoki eng qiyin narsadan boshlash (masalan bot yoki marshrut). Bu buyurtmachi asosiy narsani (do'konni topish) eng muhim deb bilmaganda yoki texnik xavfni erta tekshirish kerak bo'lganda yaxshiroq.
- **Tekshiruv savoli:** Nega admin dashboard Telegram botdan oldin quriladi?
- **Holat:** needs review

## 2026-12-13 — Transkripsiya noaniqligi va ASSUMPTION
- **Faza / stage:** 1 (Brainstorm)
- **Qaror / vaziyat:** "to'lov moslashgan" iborasi ikki xil o'qilishi mumkin edi; dasturchi "onlayn to'lov + responsive" deb qaror qildi, PRD da ASSUMPTION deb belgilandi.
- **Nega:** Buyurtmachidan so'ray olmasak, qaror qilamiz, lekin uni yashirmaymiz: ASSUMPTION belgisi, OPEN_QUESTIONS dagi yozuv va decisions.md keyin uni tekshirish va kerak bo'lsa o'zgartirishga imkon beradi.
- **Muqobil:** Jimgina bitta talqinni tanlash. Bu tez, lekin buyurtmachi boshqa narsani nazarda tutgan bo'lsa, butun to'lov qismi behuda bo'lib chiqadi.
- **Tekshiruv savoli:** ASSUMPTION ni PRD ga yozishdan nima foyda?
- **Holat:** needs review

## 2026-12-14 — To'lov agregatori va "sotuvchi kim" (merchant of record)
- **Faza / stage:** 3 (Planning)
- **Qaror / vaziyat:** Onlayn to'lov bitta litsenziyali to'lov tashkiloti (agregator) orqali; har do'kon sotuvchi, shuning uchun pul har do'konga alohida o'tishi (split / marketplace) kerak.
- **Nega:** O'zbekistonda kichik sotuvchi Uzcard/Humo ga to'g'ridan-to'g'ri ulana olmaydi — faqat bank "acquirer" bo'la oladi. Agregator bitta API da barcha usullarni beradi va karta ma'lumotini o'z sahifasida oladi, shuning uchun bizning serverga karta raqami umuman kelmaydi (xavf va qonuniy javobgarlik kamayadi). "Sotuvchi kim" savoli pul kimning hisobiga tushishi, chekni kim berishi va qaytarishni kim qilishini hal qiladi.
- **Muqobil:** Har usulga alohida integratsiya (Click, Payme, bank...) — ko'p shartnoma va ko'p nosozlik nuqtasi; markaz yagona sotuvchi — oddiyroq, lekin do'konlar bilan pul hisob-kitobi markazga tushadi.
- **Tekshiruv savoli:** Nega to'lov summasini brauzerdan emas, serverda hisoblaymiz?
- **Holat:** needs review

## 2026-12-14 — Xarita "ma'lumot" sifatida (data-driven), statik fayl emas
- **Faza / stage:** 3 (Planning)
- **Qaror / vaziyat:** Qavatlar va zonalar bazada saqlanadi, admin xarita muharriri orqali qo'shadi; sayt ularni chizadi.
- **Nega:** Agar xarita qo'lda chizilgan SVG fayl bo'lsa, har yangi do'kon yoki qavat uchun dasturchi faylni o'zgartirib, qayta deploy qilishi kerak. Ma'lumot bazada bo'lsa, xodim o'zi qo'shadi va darhol chiqadi; qidiruv, analitika va QR ham shu ma'lumotga bog'lanadi.
- **Muqobil:** Statik SVG — juda tez boshlanadi va bitta qavat uchun yetarli; tayyor indoor-map xizmatlari — kuchli, lekin pullik va bog'lanib qolish xavfi.
- **Tekshiruv savoli:** Statik SVG qachon yetarli bo'lardi?
- **Holat:** needs review

## 2026-12-14 — Reliz (release), stage va qadam
- **Faza / stage:** 3 (Planning)
- **Qaror / vaziyat:** Ish R1 va R2 relizlarga, har reliz stage'larga, har stage A/B/C/D qadamlarga bo'lindi (`docs/STAGES.md`).
- **Nega:** **Reliz** — foydalanuvchiga chiqariladigan, o'z versiya raqami bor tayyor holat (masalan R1 = 0.6.0: portal ishlaydi, lekin to'lov hali yo'q). Relizdan keyin buyurtmachi foydalana boshlaydi va fikr beradi. **Stage** — 1–3 kunlik bo'lak, oxirida VERSION + CHANGELOG + git tag. **Qadam (A/B/C/D)** — bitta kichik commit. Agar biror narsa buzilsa, butun loyihani emas, bitta qadamni qaytarasiz.
- **Muqobil:** Hammasini bitta katta relizda chiqarish. Bu faqat juda kichik loyihada yaxshi; bizda to'lov va fiskal chek 2 haftaga sig'maydi va portalni kechiktiradi.
- **Tekshiruv savoli:** Nega to'lov R1 ga emas, R2 ga qo'yildi va R1 nimani beradi?
- **Holat:** needs review

## 2026-12-14 — Har do'kon o'z merchant hisobi va fiskal chek
- **Faza / stage:** 2–3
- **Qaror / vaziyat:** Bitta agregator + split o'rniga har do'kon o'z to'lov kalitlari va virtual kassasi bilan ulanadi; har to'lovga chek avtomatik chiqadi.
- **Nega:** **Merchant** — to'lovni qabul qiluvchi, pul uning hisobiga tushadi. Har do'kon o'zi merchant bo'lsa, pul platformadan o'tmaydi va uni bo'lish (split) shart emas. Platforma faqat do'kon kaliti bilan to'lovni yaratadi va javobni (webhook) shu kalit bilan tekshiradi; kalitlar shifrlangan saqlanadi. **Fiskal chek** — soliq uchun majburiy elektron chek; u do'kon virtual kassasi va tovarning **MXIK** kodi orqali chiqadi, shuning uchun katalogda MXIK maydoni kerak.
- **Muqobil:** Markaz merchant bo'lib, pulni agregator orqali do'konlarga bo'ladi (split). Bu markaz o'zi sotganda yoki do'konlarning o'z hisobi bo'lmaganda yaxshi, lekin huquqiy yuk ko'proq.
- **Tekshiruv savoli:** Nega har do'konning to'lov kaliti shifrlangan bo'lishi va brauzerga hech qachon chiqmasligi kerak?
- **Javob (2026-12-14):** "Xavfsizlik yuzasidan" — yo'nalish to'g'ri, lekin aniq xavf (kalit bilan soxta "to'landi" xabari, to'lovni bekor qilish/qaytarish) aytilmadi.
- **Muvofiqlashtirildi (2026-12-14):** dasturchi talabi — kalit versiyalari, bekor qilish, almashtirish tarixi — PRD v0.4 F31, NFR va ARCHITECTURE 5.1–5.2 (S9–S12) bilan bog'landi. Holat dasturchi xavfni o'z so'zi bilan tushuntirgach `understood` bo'ladi.
- **Holat:** needs review

## 2026-12-14 — Kalit versiyasi, almashtirish (rotation) va bekor qilish (revocation)
- **Faza / stage:** 3 (Planning), R2 Stage 7 da quriladi
- **Qaror / vaziyat:** Dasturchi talabi bo'yicha har do'kon kaliti versiyalanadi, bekor qilinadi va tarixi saqlanadi. Men qo'shgan tafsilotlar: har tranzaksiya qaysi kalit versiyasi bilan yaratilganini saqlaydi; eski kalit 72 soat (ASSUMPTION, #33) faqat eski webhooklarni tekshiradi; envelope encryption.
- **Nega:** Kalitni shunchaki ustidan yozsak, (1) kim va qachon almashtirgani yo'qoladi, (2) almashtirish paytida yo'lda bo'lgan to'lovlarning webhooki yangi kalit bilan mos kelmay xato beradi. **Rotation** — rejali almashtirish, eski kalit biroz "nafaqada" turadi. **Revocation** — favqulodda to'xtatish, eski kalit darhol ishlamaydi. **Envelope encryption** — har sir o'z kaliti bilan, u esa bitta master kalit bilan shifrlanadi; master kalitni almashtirish uchun butun bazani qayta yozish shart emas.
- **Muqobil:** Har do'kon kalitini `.env` da saqlash — 2–3 do'kon uchun oddiy, lekin har o'zgarish deploy talab qiladi va tarix yo'q.
- **Tekshiruv savoli:** Nega kalit bekor qilinganda emas, balki almashtirilganda eski kalitga "grace" muddati beriladi?
- **Holat:** needs review

## 2026-12-14 — Bot bazaga emas, ichki API ga ulanadi; fon vazifalari (worker)
- **Faza / stage:** 3 (Planning)
- **Qaror / vaziyat:** Python bot ma'lumotni Next.js ichki API si orqali oladi (servis tokeni bilan). Rejali ishlar (aksiya muddati, chek qayta yuborish, kalit grace) alohida `worker` jarayonida `pg-boss` navbati bilan.
- **Nega:** Ruxsatlar, moderatsiya va analitika qoidalari bitta joyda (Next.js) yashasa, bot ularni chetlab o'ta olmaydi va ikki tilda ikki marta yozilmaydi. **Worker** — foydalanuvchi so'rovini kutmasdan ishlaydigan jarayon: "har 10 daqiqada muddati o'tgan aksiyani yop" kabi ishlar sahifa ochilishini sekinlashtirmaydi va xato bo'lsa qayta uriniladi.
- **Muqobil:** Bot to'g'ridan-to'g'ri PostgreSQL ga ulanishi — tezroq, lekin qoidalar ikki joyda; Redis + BullMQ navbati — katta yuklamada yaxshi, lekin yana bitta servis.
- **Tekshiruv savoli:** Agar bot bazaga to'g'ridan-to'g'ri ulansa va ijarachi ruxsati superadmin tomonidan o'chirilsa, qanday xato yuz berishi mumkin?
- **Javob (2026-12-14):** To'g'ri va batafsil: permission bypass, eskirgan ruxsat (stale authorization), tenant isolation buzilishi, audit buzilishi; to'g'ri sxema bot → ichki API → PostgreSQL. Qo'shimcha majburiy talablar ham berildi (ARCHITECTURE 5.0, S19–S27). Matn tayyor tahlilga o'xshaydi — o'z so'zi bilan bir-ikki gaplik tushuntirishdan keyin `understood`.
- **Holat:** needs review

## 2026-12-14 — Qatlamli himoya: server tekshiruvi + PostgreSQL RLS
- **Faza / stage:** 3 (Planning), Stage 1 da quriladi
- **Qaror / vaziyat:** Dasturchi talabi bilan ruxsat har amalda serverda tekshiriladi va qo'shimcha ravishda PostgreSQL RLS yoqiladi. Men tanlagan tafsilot: ilova `mall_app` roli bilan ulanadi (`BYPASSRLS` yo'q), har tranzaksiyada `app.store_ids` o'rnatiladi; audit log faqat INSERT + xesh zanjiri.
- **Nega:** **RLS (Row-Level Security)** — baza o'zi "bu foydalanuvchi qaysi qatorlarni ko'ra oladi" qoidasini qo'llaydi. Kodda bitta `where store_id = …` unutilsa ham, baza boshqa do'kon qatorini bermaydi. Bu **defense in depth** (qatlamli himoya): bir qatlam xato qilsa, ikkinchisi ushlab qoladi. Asosiy tekshiruv baribir serverda, chunki RLS "nima qilish mumkin" (masalan narxni o'zgartirish ruxsati) qoidalarini bilmaydi.
- **Muqobil:** Faqat ilova kodidagi tekshiruv — oddiyroq, lekin bitta xato butun ijarachi ma'lumotini ochadi; har do'konga alohida baza — kuchli izolyatsiya, lekin 10–15 do'kon pilotiga juda og'ir.
- **Tekshiruv savoli:** Nega ilova bazaga jadval egasi (`mall_owner`) roli bilan ulanmasligi kerak?
- **Javob (2026-12-14):** "Mall owner alohida subdomen bo'lib ishlaydi, env ga kiritaman" — savol noto'g'ri tushunildi: `mall_owner` majmua egasi emas, PostgreSQL foydalanuvchisi edi. Nom chalkash bo'lgani uchun `db_migrator` / `db_app` ga o'zgartirildi (lessons.md). To'g'ri javob: egasi roli RLS ni chetlab o'tadi va jadvalni o'chira oladi; ilova shu rol bilan ishlasa, bitta xato yoki SQL injection butun bazani ochadi yoki buzadi.
- **Holat:** needs review

## 2026-12-14 — Subdomenlar, host-only cookie va mijoz/xodim ajratish
- **Faza / stage:** 3 (Planning), Stage 1 da quriladi
- **Qaror / vaziyat:** Sayt, superadmin paneli va do'kon kabineti alohida subdomenlarda, lekin bitta Next.js ilovada (`Host` bo'yicha yo'naltirish). Mijozlar faqat saytda ro'yxatdan o'tadi; xodimlar faqat taklif bilan. Do'kon faqat o'z mijozlarini ko'radi.
- **Nega:** Brauzer cookie ni u qo'yilgan hostga yuboradi. Cookie `Domain` siz (host-only) qo'yilsa, `[domen]` dagi mijoz sessiyasi `admin.[domen]` ga umuman yuborilmaydi — bu bepul va kuchli ajratish. Uchta alohida ilova o'rniga bitta ilova: bitta build va deploy, kod takrorlanmaydi. Mijoz va xodim alohida jadvalda — mijoz xato bilan xodim huquqini ololmaydi.
- **Muqobil:** Uchta alohida Next.js ilova — jamoalar yoki reliz sikllari har xil bo'lsa yaxshi, lekin 2 haftaga og'ir; bitta host `/admin` yo'li bilan — oddiy, lekin cookie va kirish qoidalari umumiy.
- **Tekshiruv savoli:** Nega cookie ga `Domain=.[domen]` qo'ysak, ajratish buziladi?
- **Javob (2026-12-14):** `Set-Cookie: __Host-mall_session=TOKEN; Path=/; Secure; HttpOnly; SameSite=Lax` — "har bir ilova o'z cookie sini faqat o'z hostida saqlashi kerak". To'g'ri va amaliy: `__Host-` prefiksi `Domain` ni taqiqlaydi. Qo'shimcha: har host uchun alohida nom, admin/kabinetda `SameSite=Strict` (ARCHITECTURE 5.0.1).
- **Holat:** understood

## 2026-12-14 — Next.js 16 proxy: rewrite va redirect; til kodi va URL segmenti
- **Faza / stage:** 4, Stage 1 A
- **Qaror / vaziyat:** `src/proxy.ts` (Next.js 16 da `middleware` o'rniga) har so'rovda: tilsiz manzilni `/uz`, `/cy` yoki `/ru` ga **redirect** qiladi; tilli manzilni host bo'yicha `/[til]/site|admin|cabinet/...` ga **rewrite** qiladi. Qoidalar `src/lib/routing.ts` da, 9 ta unit test bilan.
- **Nega:** **Redirect** — brauzerga "boshqa manzilga o't" deydi, URL o'zgaradi (307). **Rewrite** — server ichida boshqa sahifani ko'rsatadi, foydalanuvchi URL i o'zgarmaydi: `admin.[domen]/uz` ko'rinadi, ichkarida `/uz/admin` ishlaydi. Proxy faqat yo'naltiradi; ruxsat tekshiruvi emas (har amal serverda qayta tekshiriladi). `cy` — URL dagi qisqa nom; til kodi sifatida u uelscha, shuning uchun `<html lang>` da `uz-Cyrl` ishlatiladi (SEO va ekran o'qigichlar uchun).
- **Muqobil:** next-intl ning tayyor middleware i — faqat til bo'lsa qulay, lekin host bo'yicha ajratish bilan ikki qatlam bir yo'lni qayta yozadi.
- **Tekshiruv savoli:** Nega `localhost:3000/uz/admin` superadmin paneli emas, 404 qaytaradi?
- **Holat:** needs review

## 2026-12-14 — RLS konteksti, SECURITY DEFINER va append-only audit
- **Faza / stage:** 4, Stage 1 B
- **Qaror / vaziyat:** Har so'rov tranzaksiyasi boshida `set_config('app.store_ids', …, true)` qo'yiladi (`withDbContext`). Audit log ga `db_app` faqat yoza va o'qiy oladi; trigger o'zgartirishni bloklaydi; har qator oldingisining xeshini saqlaydi; zanjir triggeri `SECURITY DEFINER`.
- **Nega:** Oxiridagi `true` — sozlama faqat shu tranzaksiyada yashaydi. Ulanishlar qayta ishlatiladi (pool): oddiy `SET` bo'lsa, bir foydalanuvchining do'koni keyingi so'rovga "yopishib" qolardi. **SECURITY DEFINER** — funksiya chaqiruvchi emas, egasi huquqi bilan ishlaydi: ijarachi kontekstida boshqa do'konlarning audit qatorlari ko'rinmaydi, lekin zanjir uchun oxirgi qator xeshi kerak. **Xesh zanjiri** — bitta eski yozuvni kimdir (hatto bazaga to'g'ridan-to'g'ri kirib) o'zgartirsa, undan keyingi barcha xeshlar mos kelmay qoladi va `audit_log_verify()` qaysi qator buzilganini ko'rsatadi.
- **Muqobil:** Audit ni alohida tashqi xizmatga yozish (masalan, faqat qo'shiladigan log storage) — katta tizimlarda kuchliroq, pilot uchun ortiqcha.
- **Tekshiruv savoli:** Agar `set_config(..., false)` (sessiya darajasi) ishlatsak, ulanishlar havzasida qanday xato chiqishi mumkin?
- **Holat:** needs review

## 2026-12-14 — Port ochiq bo'lishi: 0.0.0.0, 127.0.0.1 va localhost
- **Faza / stage:** 4, Stage 1 C
- **Qaror / vaziyat:** `next dev` fon rejimida `0.0.0.0:3000` da tinglagan edi — kompyuteringizdagi hamma tarmoq kartalarida. Endi `next dev -H localhost`: faqat shu kompyuterning o'zidan ochiladi.
- **Nega:** `0.0.0.0` = "hamma manzillarda tingla": bir Wi-Fi dagi boshqa odam `http://<sizning IP>:3000` ni ochishi mumkin edi. `127.0.0.1` / `::1` (localhost) — faqat shu kompyuter ichidagi "loopback". Bu server emas, sizning kompyuteringiz edi; Postgres esa boshidan `127.0.0.1:5433` da edi. `127.0.0.1` ni sinab ko'rdik — Next ichki rewrite i `localhost` ga murojaat qilib `::1` ga tushdi va ishlamadi, shuning uchun `localhost`.
- **Muqobil:** Firewall bilan yopish — har kompyuterda alohida sozlash kerak; telefonda test qilish kerak bo'lsa, LAN ga ataylab va vaqtincha ochiladi.
- **Tekshiruv savoli:** `netstat` da `0.0.0.0:3000` va `[::1]:3000` ni ko'rsangiz, qaysi biri tarmoqqa ochiq?
- **Holat:** needs review

## 2026-12-14 — Xodimlar kirishi: Better Auth, 2FA (TOTP), zaxira kodlar, rate limit
- **Faza / stage:** 4, Stage 1 C
- **Qaror / vaziyat:** Admin va kabinet uchun ikkita alohida Better Auth nusxasi. Ro'yxatdan o'tish o'chiq (faqat taklif; hozircha `npm run staff:create`). Sessiya qatori qaysi kirish nuqtasiga tegishli ekanini (`area`) saqlaydi. Markaz xodimiga 2FA majburiy: kirgandan so'ng `/security` sahifasiga yo'naltiriladi. Parol, TOTP va zaxira kod uchun daqiqasiga 5 ta urinish.
- **Nega:** **TOTP** — telefondagi ilova (Google Authenticator va h.k.) har 30 soniyada yangi 6 xonali kod beradi; parol o'g'irlansa ham telefonsiz kirib bo'lmaydi. **Zaxira kodlar** — telefon yo'qolsa, har biri bir marta ishlaydi (test bor). **Rate limit** — parolni taxmin qilib topishni sekinlashtiradi: 6-urinish 429 xato. **Server tekshiruvi** — har sahifada sessiya bazadan o'qiladi va rol **hozirgi** holatda tekshiriladi, shuning uchun sessiya o'chirilsa yoki rol o'zgarsa, keyingi so'rovda kirish yopiladi (cookie keshi ataylab o'chirilgan). Noto'g'ri parol va "bu yerga rolingiz to'g'ri kelmaydi" bir xil xabar beradi — tashqaridan hisob borligini bilib bo'lmaydi.
- **Muqobil:** Bitta umumiy auth (bitta cookie ikkala hostda) — sodda, lekin ijarachi sessiyasi admin hostga ham yuborilardi; SMS kod — pulli va SIM almashtirish hujumiga zaif, TOTP bepul.
- **Tekshiruv savoli:** Nega parol to'g'ri bo'lsa ham, 2FA yoqilgan xodimga birinchi qadamda sessiya cookie berilmaydi?
- **Javob (2026-12-14):** Uch bosqich: parol tekshiriladi → server vaqtinchalik holat yaratadi → TOTP to'g'ri bo'lgach to'liq sessiya cookie beriladi. "Ikkala faktor tasdiqlanmaguncha foydalanuvchi authenticated emas." To'g'ri va to'liq. Bizda vaqtinchalik holat — qisqa muddatli `__Host-admin.two_factor` cookie; u faqat 2FA endpointlarini ochadi, boshqa sahifa yoki API ni emas. Testda: parol qadamidan keyin `__Host-admin_session` yo'q.
- **Holat:** understood

## 2026-12-14 — CI (Continuous Integration) va /health
- **Faza / stage:** 4, Stage 1 D
- **Qaror / vaziyat:** Har push va PR da GitHub Actions o'zi: lint → unit test → migratsiya → DB test (haqiqiy PostgreSQL bilan) → build → tip tekshiruvi → zaiflik auditi. `GET /health` bazaga `SELECT 1` yuboradi: ishlasa 200 va versiya, ishlamasa 503.
- **Nega:** **CI** — "mening kompyuterimda ishlaydi" emas, toza mashinada ham ishlashini isbotlaydi; testi yiqilgan kod main ga kirmaydi. CI dagi baza parollari har safar tasodifiy yaratiladi va log da yashiriladi. **/health** — deploydan keyin "ilova ishga tushdimi va bazani ko'ryaptimi" degan savolga avtomatik javob; xato matni qaytarilmaydi, chunki unda server manzili bo'lishi mumkin.
- **Muqobil:** CI da bazani mock qilish — tezroq, lekin RLS va triggerlar umuman tekshirilmaydi; bizning eng muhim himoyamiz aynan shular.
- **Tekshiruv savoli:** Nega /health baza ishlamayotganda ham 200 qaytarsa yomon bo'ladi?
- **Holat:** needs review

## 2026-12-14 — React Native yoki web (PWA): kiosk → telefon oqimi
- **Faza / stage:** 4 (Stage 2 dan oldin)
- **Qaror / vaziyat:** Tavsiya (#39, siz tasdiqlaysiz): telefon uchun alohida React Native ilova emas — sayt (PWA) + Telegram bot/Mini App. Kiosk va ekranlar ham shu Next.js ilovada (`ekran.[domen]`). Premium ko'rinish CSS bilan: glass (`backdrop-filter`), animatsiya, video fon.
- **Nega:** Mijoz reklamani ko'radi → kioskdagi QR ni skanerlaydi → **shu soniyada** telefonida yo'l ochilishi kerak. React Native ilova bo'lsa, avval App Store / Google Play dan yuklab olish kerak — 50–100 MB, 1–2 daqiqa, ko'pchilik shu yerda to'xtaydi. Web sahifa yuklab olishsiz ochiladi, Android va iOS da bir xil ishlaydi. O'zbekistonda deyarli hamma telefonda Telegram bor — bot/Mini App "ilova" o'rnini bosadi. Bitta kod: sayt, kiosk, ekran, Mini App. TZ ham Next.js va SEO ni so'raydi. **PWA** — sayt telefon bosh ekraniga ikonka bilan qo'shiladi va ilovaga o'xshab ochiladi.
- **Muqobil:** React Native (Expo) — push-xabarlar, loyalty karta, oflayn rejim, kamera/Bluetooth kabi chuqur imkoniyatlar kerak bo'lsa yaxshiroq; R3 da (loyalty) shu API ustiga qo'shish mumkin. Kamchiligi: ikkinchi kod bazasi, do'kon (store) tekshiruvi, yangilanishni foydalanuvchi o'zi o'rnatadi.
- **Tekshiruv savoli:** Kiosk QR kodi React Native ilovani ochishi kerak bo'lsa, ilovasi yo'q mijoz bilan nima bo'ladi?
- **Holat:** needs review


## 2026-12-14 — Dizayn tokenlari va kunduzgi/tungi mavzu
- **Faza / stage:** 4, Stage 2.0
- **Qaror / vaziyat:** Ranglar komponentlarda emas, CSS o'zgaruvchilarida (`--canvas`, `--ink`, `--primary`, `--coral`...) turadi. Tungi rejim faqat shu o'zgaruvchilarni almashtiradi (`<html data-theme="night">`), komponentlar o'zgarmaydi. Mavzuni sahifa chizilishidan **oldin** `<head>` dagi kichik skript tanlaydi: kechqurun 18:00–06:00 yoki telefonda qorong'i rejim → tungi; foydalanuvchi tugma bilan tanlasa, o'sha tanlov `localStorage` da saqlanadi. Shrift: Manrope (konseptdagi Plus Jakarta Sans da to'liq kirill yo'q — `/ru` va `/cy` boshqa shriftda chiqib qolardi).
- **Nega:** Bitta joyda o'zgaruvchi — bitta joyda tahrir: rangni almashtirish uchun 30 ta faylni emas, bitta `globals.css` ni o'zgartiramiz. Skript React dan oldin ishlaydi, shuning uchun kechqurun sahifa avval oq bo'lib, keyin qorayib "miltillamaydi". Qoida (`pickTheme`) toza funksiya — 7 ta test bilan tekshirildi va o'sha funksiyaning matni skriptga ko'chiriladi, ya'ni test qilingan kod aynan brauzerda ishlaydi.
- **Muqobil:** Har komponentda `dark:` klasslari (har joyda ikki rang yozish, unutish oson); mavzuni serverda soat bo'yicha tanlash (server vaqti va mijoz vaqti farq qilishi mumkin, sahifani keshlab bo'lmaydi).
- **Tekshiruv savoli:** Agar mavzuni React komponenti `useEffect` ichida tanlasa, kechqurun sahifa ochilganda foydalanuvchi nimani ko'radi?
- **Holat:** needs review

## 2026-12-14 — Fail-closed va fail-open: xavfsizlik tekshiruvi buzilsa nima bo'ladi
- **Faza / stage:** 4 (hooklarni tiklash)
- **Qaror / vaziyat:** Sir tekshiruvi (`security_check.py`) endi **fail-closed**: kirish buzilgan bo'lsa, skript qulasa yoki Python topilmasa — amal bloklanadi. Prompt logi (`log_prompt.py`) esa ataylab **fail-open**: u buzilsa ham prompt o'tadi, xato `.claude/hook-errors.log` ga yoziladi. Qo'shimcha himoya qatlami — git **pre-commit** hook: qaysi asbob yoki kim yozganidan qat'i nazar, staged diffda sir, haqiqiy `.env` yoki kalit fayli bo'lsa commit to'xtaydi.
- **Nega:** Xavfsizlik tekshiruvi "ishlamay qolsa — o'tkazib yuboraveraman" desa, eng yomon paytda (xato bo'lganda) himoya yo'qoladi va buni hech kim sezmaydi — bugun aynan shunday bo'ldi. Log esa qulay vosita: uning xatosi ishingizni to'xtatmasligi kerak. Bitta qatlam yetmaydi: Claude Code hooki faqat Claude ichida ishlaydi, pre-commit esa hamma uchun.
- **Muqobil:** Hammasini fail-open qoldirish (qulay, lekin himoya jim o'chadi); hammasini fail-closed qilish (log xatosi ham ishni to'xtatardi); tayyor skaner (gitleaks) — kuchliroq, lekin qo'shimcha o'rnatish talab qiladi; repo ochiq bo'lishidan oldin CI ga qo'shamiz.
- **Tekshiruv savoli:** Nega sir tekshiruvini fail-closed, prompt logini esa fail-open qildik? Teskarisi bo'lsa nima bo'lardi?
- **Holat:** needs review

## 2026-12-14 — Server action, validatsiya va audit: admin formasi qanday himoyalanadi
- **Faza / stage:** 4 (Stage 2A)
- **Qaror / vaziyat:** Do'kon va kategoriya formalari Next.js server action orqali saqlanadi. Har yozuvda tartib: (1) sessiya va 2FA tekshiruvi, (2) rol ruxsati (`canCatalog`), (3) zod bilan validatsiya, (4) bitta tranzaksiyada yozuv + audit qatori.
- **Nega:** Brauzerdagi tugmani yashirish xavfsizlik emas — har kim so'rovni qo'lda yuborishi mumkin. Shuning uchun ruxsat va validatsiya **serverda** qayta tekshiriladi. Yozuv va audit bitta tranzaksiyada bo'lgani uchun "o'zgardi, lekin jurnalda yo'q" holati bo'lmaydi.
- **Muqobil:** Alohida REST API (`/api/stores`) + klient fetch. Mobil ilova yoki bot ham shu API dan foydalanishi kerak bo'lganda yaxshiroq (Stage 6 da bot uchun ichki API qo'shamiz).
- **Tekshiruv savoli:** Analyst rolida "Saqlash" tugmasi ko'rinmaydi. Nega baribir serverda ham ruxsatni tekshiramiz?
- **Holat:** needs review

## 2026-12-14 — Katta rasmlar: asl nusxa + har ekranga mos o'lcham (responsive images)
- **Faza / stage:** 4 (Stage 2B taklifi, F38)
- **Qaror / vaziyat:** 4K asl rasm saqlanadi, undan avtomatik 480, 960, 1600, 2560 va 3840 px kenglikdagi WebP/AVIF nusxalar tayyorlanadi (sharp kutubxonasi). Brauzer `srcset` orqali o'z ekraniga mosini o'zi tanlaydi.
- **Nega:** 4K rasm 8–30 MB; telefonda u bir necha soniya yuklanadi va internet pulini yeydi. Telefon ekraniga 960 px yetarli (~150 KB), zoom va 4K reklama ekrani esa 3840 px oladi. Asl nusxa saqlangani uchun keyin yangi format chiqsa qayta tayyorlash mumkin.
- **Muqobil:** Bitta kichraytirilgan nusxa saqlash (oddiy, lekin 4K ekranda xira ko'rinadi va sifat abadiy yo'qoladi) yoki tayyor CDN xizmati (Cloudinary va h.k. — qulay, lekin oylik to'lov va ma'lumot chet elda).
- **Tekshiruv savoli:** Nega mijozning telefoniga 4K asl rasmni to'g'ridan-to'g'ri yubormaymiz?
- **Holat:** needs review

## 2026-12-14 — Sudrab saralash: HTML5 drag-and-drop + klaviatura tugmalari, har o'zgarish darhol saqlanadi
- **Faza / stage:** 4 (Stage 2B, F39)
- **Qaror / vaziyat:** Tovar kartalari brauzerning o'z drag-and-drop API si bilan suriladi; har kartada ← → tugmalari ham bor (klaviatura, ekran o'quvchi va telefon uchun — telefonda HTML5 drag ishlamaydi). Qo'yib yuborilgach tartib serverga yuboriladi, server faqat shu do'kon tovarlarini qabul qiladi va `position` ni 10, 20, 30… qilib yozadi.
- **Nega:** Qo'shimcha kutubxonasiz (dnd-kit) ishlaydi; sichqoncha bo'lmagan foydalanuvchi ham tartiblay oladi (WCAG: har amal klaviaturada ham bajarilishi kerak). Server mijozdan kelgan ro'yxatga ishonmaydi: boshqa do'kon tovarining id si yuborilsa, u shunchaki e'tiborsiz qoladi.
- **Muqobil:** dnd-kit (silliqroq animatsiya, telefonda ham sudrash; lekin +1 dependency) yoki "tartib raqami" maydonini qo'lda yozish (oddiy, lekin noqulay).
- **Tekshiruv savoli:** Qidiruv yoqilganda nega sudrashni o'chirib qo'ydik?
- **Holat:** needs review

## 2026-12-14 — Fayl va bazani birga o'zgartirish: avval fayl, keyin tranzaksiya, xatoda tozalash
- **Faza / stage:** 4 (Stage 2B, F38)
- **Qaror / vaziyat:** Rasm yuklashda avval WebP fayllar diskka yoziladi, keyin bazaga qator tranzaksiyada qo'shiladi; tranzaksiya yiqilsa fayllar o'chiriladi. O'chirishda teskari: avval baza (commit), keyin fayllar.
- **Nega:** Disk va Postgres bitta tranzaksiyaga kirmaydi. Shu tartib bilan eng yomon holatda diskda "yetim" fayl qoladi (zararsiz), lekin bazada fayli yo'q rasm (sinib ko'rinadigan) hech qachon qolmaydi. Bir vaqtda 2 ta yuklash 8 ta limitdan oshmasligi uchun tovar qatori `FOR UPDATE` bilan qulflanadi.
- **Muqobil:** Rasmni bazaga (bytea) saqlash — tranzaksiya oson, lekin baza GB larga o'sadi va zaxira nusxa sekinlashadi.
- **Tekshiruv savoli:** Agar baza o'chirildi, lekin fayl o'chirilmay qolsa nima bo'ladi, aksincha bo'lsa-chi?
- **Holat:** needs review

## 2026-12-14 — Pointer events: bitta kod barmoq, qalam va sichqoncha uchun
- **Faza / stage:** 4 (Stage 2B, F39)
- **Qaror / vaziyat:** HTML5 drag-and-drop o'rniga pointer events (`pointerdown/move/up`, `setPointerCapture`) bilan sudrab saralash; ⠿ tutqichda `touch-action: none`, qolgan joyda sahifa odatdagidek aylanadi.
- **Nega:** HTML5 drag-and-drop sensorli ekranda (kassa monobloki, planshet) umuman ishlamaydi. Pointer events bitta API bilan hammasini qamrab oladi. Tutqich alohida bo'lgani uchun karta ustida barmoq bilan aylantirish buzilmaydi.
- **Muqobil:** tayyor kutubxona (dnd-kit) — yaxshi, lekin yangi dependency; bizga bitta panjara uchun 150 qator yetdi.
- **Tekshiruv savoli:** Nega butun kartaga emas, faqat tutqichga `touch-action: none` qo'ydik?
- **Holat:** needs review

## 2026-12-14 — DDoS va yuklama: himoya qatlamlari
- **Faza / stage:** 4 (xavfsizlik), 5 (deploy)
- **Qaror / vaziyat:** bitta Node jarayon ~350 so'rov/s ko'tardi. Haqiqiy DDoS ilovagacha yetmasligi kerak: CDN/DDoS xizmati → nginx (so'rov chegarasi, statik rasmlar) → ilova (har foydalanuvchiga limit, rasm navbati chegarasi).
- **Nega:** hujum trafigini ilova ichida "sanash" ham CPU yeydi; uni tarmoq chetida to'xtatish arzon. Ilova ichidagi limit esa bitta akkauntning suiiste'molidan himoya qiladi.
- **Muqobil:** faqat ilova ichida IP bo'yicha limit — proksi ortida IP soxtalashtiriladi va baribir server ishlaydi.
- **Tekshiruv savoli:** Rasm qayta ishlash navbatini nega 8 bilan cheklab, qolganiga "band" javobini qaytaramiz?
- **Holat:** needs review

## 2026-12-14 — Offline-first: lokal kesh + sinxron navbat
- **Faza / stage:** 3 (reja, F46, F47)
- **Qaror / vaziyat:** desktop va kiosk ma'lumot va rasmlarni o'z diskida saqlaydi; birinchi marta to'liq yuklab oladi, keyin faqat o'zgarganini (versiya raqami bo'yicha). Internet yo'qligida qilingan amal navbatga yoziladi va ulanganda yuboriladi.
- **Nega:** rasm har safar tarmoqdan kelmaydi — tez ochiladi, trafik tejaladi, internet uzilsa ham ishlaydi. Eng qiyin joyi — ziddiyat: ikki kassa oxirgi donani bir vaqtda sotsa, kim yutadi (#62).
- **Muqobil:** har doim onlayn (oddiy, lekin internet uzilsa savdo to'xtaydi); faqat brauzer keshi (brauzer joy tugasa o'chirishi mumkin).
- **Tekshiruv savoli:** Offline sotuvda qoldiq ziddiyati qanday paydo bo'ladi va uni kim hal qiladi?
- **Holat:** needs review

## 2026-12-14 — Himoya ikki qavat: ilova tekshiradi, baza ham tekshiradi (moderatsiya triggerlari)
- **Faza / stage:** 4 (Stage 2B/2C, F9)
- **Qaror / vaziyat:** Tekshiruv yoqilgan do'kon tovarni o'zi nashr qila olmaydi: servis `pending` qiladi, bundan tashqari PostgreSQL trigger ham markaz xodimi bo'lmagan kishining `published` qilishini yoki saytdagi tovarning nomi/rasmini o'zgartirishini rad etadi.
- **Nega:** Ilovada bitta tekshiruv unutilsa (yangi endpoint, xato), trigger baribir to'xtatadi. Bu "defense in depth" — bitta qulf buzilsa, ikkinchisi turadi. Narx va qoldiq tekshiruvsiz o'zgaradi, chunki do'kon narxni darhol o'zgartira olishi kerak (#65).
- **Muqobil:** Faqat ilovada tekshirish — oddiyroq, lekin bitta xato butun moderatsiyani chetlab o'tadi.
- **Tekshiruv savoli:** Nega narx o'zgarishi tekshiruvga tushmaydi, lekin rasm o'zgarishi tushadi?
- **Holat:** needs review

## 2026-12-14 — "Yo'qolgan yangilanish" va versiya raqami (optimistic locking)
- **Faza / stage:** 4 (Stage 2C, F29)
- **Qaror / vaziyat:** Ruxsatlar formasi ochilgandagi versiyani yashirin maydonda yuboradi. Saqlashda server qatorni qulflaydi (`FOR UPDATE`), versiyani solishtiradi; boshqa kishi oldinroq saqlagan bo'lsa — "sahifani yangilang" xatosi.
- **Nega:** Ikki superadmin bir vaqtda tahrirlasa, ikkinchisi birinchisining o'zgarishini bilmasdan o'chirib yuborardi. Xavfsizlik sozlamasi jimgina yo'qolmasligi kerak.
- **Muqobil:** "Oxirgi yozgan yutadi" (oddiy, lekin ma'lumot yo'qoladi) yoki forma ochiq turgan vaqtda qulf (qulf osilib qoladi).
- **Tekshiruv savoli:** Versiya tekshiruvi bo'lmasa, qanday holatda superadminning o'zgarishi yo'qoladi?
- **Holat:** needs review

## 2026-12-14 — Bitta qidiruv kaliti: lotin, kirill va rus bir xil topiladi
- **Faza / stage:** 4 (Stage 2D, F3)
- **Qaror / vaziyat:** Matn ham, qidiruv so'zi ham bitta funksiyadan o'tadi: kirill harflari o'zbek lotiniga (қ→q, ў→o, ш→sh), apostrof olib tashlanadi, "ye"→"e". Shunda «Шарқ», "Sharq" va "ШАРК" bitta "sharq" bo'ladi. Do'konlar xotirada filtrlanadi (bir necha yuz qator).
- **Nega:** Toshkentda odamlar ikkala alifboda yozadi; bitta funksiya bo'lsa, saqlangan matn va so'rov hech qachon "ajrab" qolmaydi. Bir necha yuz qatorni JS da filtrlash 1 ms dan kam.
- **Muqobil:** PostgreSQL full-text search (o'zbek lug'ati yo'q) yoki Meilisearch (alohida servis) — minglab tovar bo'ylab qidiruv kerak bo'lganda.
- **Tekshiruv savoli:** Nega NFKD normalizatsiyani kirill harflarini almashtirishdan *keyin* qilamiz?
- **Holat:** needs review

## 2026-12-14 — Streaming va HTTP status: nega "topilmadi" sahifasi 200 qaytaradi
- **Faza / stage:** 4 (Stage 2D)
- **Qaror / vaziyat:** Next 16 sahifaning "qobig'ini" darhol yuboradi; do'kon bazadan keyinroq o'qiladi. Status kodi birinchi baytlar bilan ketib bo'lgan, shuning uchun noma'lum do'kon uchun 404 emas, 200 + `noindex` va tarjima qilingan "Do'kon topilmadi" paneli.
- **Nega:** Bu Next hujjatida yozilgan xatti-harakat; `noindex` qidiruv tizimlariga bu sahifani indekslamaslikni aytadi. Tezlik (qobiq darhol chiqadi) foydaliroq.
- **Muqobil:** proxy.ts da slugni oldindan tekshirib haqiqiy 404 qaytarish — har so'rovda qo'shimcha baza so'rovi.
- **Tekshiruv savoli:** Nima uchun streaming boshlangandan keyin status kodini o'zgartirib bo'lmaydi?
- **Holat:** needs review

## 2026-12-15 — Xarita = bitta JSON hujjat + optimistik qulf (revision)
- **Faza / stage:** 4 (Build), Stage 3
- **Qaror / vaziyat:** Har xarita versiyasi `map_versions.doc` da bitta JSON; `floors`/`zones` jadvallari undan qayta yoziladigan indeks. Har saqlashda `revision` yuboriladi; bazadagi revision boshqa bo'lsa — "stale" xato.
- **Nega:** Muharrirda bir sudrash — bitta yozuv; versiya va orqaga qaytish — hujjat nusxasi. Optimistik qulf ikki kishi bir vaqtda tahrirlaganda birining ishini jimgina o'chirib yuborishdan saqlaydi: kim oldin saqlasa o'tadi, ikkinchisi "yangilang" xabarini ko'radi.
- **Muqobil:** Har zona alohida qator (normallashgan) — SQL so'rovlar uchun qulay, lekin har harakat ko'p yozuv; pessimistik qulf ("hozir X tahrirlayapti") — oddiyroq, lekin kimdir oynani ochiq qoldirsa hamma kutadi.
- **Tekshiruv savoli:** Ikki muharrir bir vaqtda saqlasa, revision qanday himoya qiladi?
- **Holat:** needs review

## 2026-12-15 — Eng qisqa yo'l: Dijkstra va "soniya" narxi
- **Faza / stage:** 4 (Build), Stage 3D
- **Qaror / vaziyat:** Yo'laklar graf (tugun + qirra), do'kon/lift eng yaqin tugunga ulanadi, bir xil `connector` kalitli liftlar qavatlararo bog'lanadi. Dijkstra eng arzon yo'lni topadi; narx metr emas, soniya (lift kutish 30 s).
- **Nega:** Dijkstra har qadamda eng yaqin hali ko'rilmagan tugunni oladi va qo'shnilarining masofasini yangilaydi — manfiy narx bo'lmasa, eng qisqa yo'l kafolatlanadi. Soniya liftni kutish va yurishni bitta o'lchovga keltiradi.
- **Muqobil:** A* — katta xaritada tezroq (yo'nalish taxmini bilan), bizda graf kichik; serverda hisoblash — kioskda internet bo'lmasa ishlamaydi.
- **Tekshiruv savoli:** Nega narxni metrda emas, soniyada hisobladik?
- **Holat:** needs review

## 2026-12-15 — Hook buyruqni qanday "o'qiydi" (false positive)
- **Faza / stage:** 4 (Build, stage-3, tooling)
- **Qaror / vaziyat:** docs_check hook'i `git commit` so'zini buyruqning istalgan joyida qidirardi, shuning uchun `grep "git commit"` ham commit deb hisoblandi. Endi buyruq `&&`, `||`, `;`, `|` bo'yicha bo'laklarga ajratiladi, qo'shtirnoq ichidagi matn olib tashlanadi va faqat `git` bilan *boshlangan* bo'lak hisobga olinadi. PowerShell buyruqlari ham tekshiriladigan bo'ldi.
- **Nega:** "So'z bor" degani "buyruq bajarildi" degani emas. Yolg'on signal (false positive) zararsiz ko'rinadi, lekin ko'payib ketsa, odam va AI ogohlantirishlarga e'tibor bermay qo'yadi, keyin haqiqiy muammo ham o'tib ketadi.
- **Muqobil:** To'liq shell parser (masalan, `shlex` yoki bashlex) — aniqroq, lekin Bash va PowerShell sintaksisi farq qiladi va bu kichik hook uchun ortiqcha murakkablik. Hook hech narsani to'xtatmaydi, shuning uchun oddiy qoida yetarli.
- **Tekshiruv savoli:** Nega testda nafaqat "haqiqiy commit topildi", balki "faqat eslatilgan commit topilmadi" holatini ham tekshirdik?
- **Holat:** needs review

## 2026-12-15 — Yagona manba (single source of truth) va build-time env
- **Faza / stage:** 4 (Build, stage-3)
- **Qaror / vaziyat:** `/health` versiyani `web/package.json` dan o'qirdi; 0.2.0 relizida u yangilanmagani uchun 0.1.0 ko'rsatdi. Endi `next.config.ts` ildizdagi `VERSION` faylini bir marta o'qiydi va `env.APP_VERSION` orqali kodga joylaydi (inline). Fayl yo'q yoki `X.Y.Z` emas bo'lsa, build to'xtaydi.
- **Nega:** Bir qiymat ikki joyda saqlansa, ertami-kechmi ular farq qiladi. Qiymatni build paytida joylash ishlab turgan serverga `VERSION` faylining o'zi kerak emasligini bildiradi (deploy konteynerida repo ildizi bo'lmasligi mumkin). "Fail loudly" — noto'g'ri versiya bilan jim ishlagandan ko'ra build'ning to'xtashi yaxshiroq.
- **Muqobil:** Har relizda `package.json` ni ham ko'tarish — oddiy, lekin bir marta unutildi. Har so'rovda faylni diskdan o'qish — server faylni topa olmasa, `/health` buziladi.
- **Tekshiruv savoli:** `VERSION` ni o'zgartirgandan keyin dev serverda yangi versiya ko'rinishi uchun nima qilish kerak va nega?
- **Holat:** understood (2026-12-15: afzalliklar to'g'ri — har so'rovda disk o'qilmaydi, barcha instansiyalar bir xil versiya, eski build eski qiymatni saqlaydi. Tuzatish: manba endi `package.json` emas, ildizdagi `VERSION`; dev serverda rebuild emas, qayta ishga tushirish yetarli)

## 2026-12-15 — Holat URL'da: QR havolasi va hydration
- **Faza / stage:** 4 (Build, stage-3, "Telefonga olish" QR)
- **Qaror / vaziyat:** Kiosk QR'i hech qanday server yozuvisiz ishlaydi: marshrut holati to'liq havolaning o'zida (`/uz/map?store=…&from=…&lift=1`). Sahifa shu parametrlarni ko'rsa, marshrutni o'zi ochadi. QR brauzerda chiziladi; saytning manzili (`origin`) `useSyncExternalStore` bilan olinadi — serverda bo'sh, brauzerda `window.location.origin`.
- **Nega:** Holat URL'da bo'lsa, havolani istalgan telefonga, chatga yoki stikerga berish mumkin, bazada "sessiya" saqlash va uni tozalash kerak emas. `window` serverda yo'q: uni render paytida to'g'ridan-to'g'ri o'qisak, server HTML'i va brauzer HTML'i farq qiladi (hydration xatosi). `useSyncExternalStore` serverga bitta qiymat, brauzerga boshqasini to'g'ri beradi.
- **Muqobil:** Serverda qisqa kod (`/r/AB12`) saqlash — QR kichikroq va analitika osonroq, lekin jadval, muddat va tozalash kerak bo'ladi; QR analitikasi Stage 4 da `src=` parametri bilan keladi.
- **Tekshiruv savoli:** Nega QR'ni server render paytida emas, brauzerda yasaymiz va `window.location.origin` ni nega oddiy o'zgaruvchiga o'qimadik?
- **Holat:** needs review

## 2026-12-15 — Server env yoki NEXT_PUBLIC_ env, deep link
- **Faza / stage:** 4 (Build, stage-3, "Telegramda ochish")
- **Qaror / vaziyat:** Bot nomi `TELEGRAM_BOT_USERNAME` (server env) da; server komponent uni o'qib, tekshirib (`botUsername()`), tugmaga beradi. Havola — Telegram "deep link": `https://t.me/<bot>?start=store-<slug>`; bot ochilganda `/start store-<slug>` oladi va (Stage 6 da) shu do'konni ko'rsatadi. Nom bo'sh yoki noto'g'ri bo'lsa tugma ko'rinmaydi.
- **Nega:** `NEXT_PUBLIC_*` qiymatlari **build paytida** brauzer kodiga yozib qo'yiladi — bot nomini o'zgartirish uchun qayta build kerak bo'lardi. Server env esa ishga tushganda o'qiladi. Bot nomi sir emas, lekin bu qoida sirlar uchun ham bir xil: sir hech qachon `NEXT_PUBLIC_` ga qo'yilmaydi. Nom tekshiruvi (`...bot` bilan tugaydi, 5–32 belgi) xato yozilgan sozlama sababli buzuq havola chiqishining oldini oladi.
- **Muqobil:** `NEXT_PUBLIC_TELEGRAM_BOT` — oddiyroq (klient komponent o'zi o'qiydi), lekin har o'zgarishda rebuild. Bot nomini bazada (admin sozlamalari) saqlash — markaz o'zi o'zgartira oladi, lekin hozir sozlamalar sahifasi yo'q.
- **Tekshiruv savoli:** Nega `/start` payload'iga do'kon `id` (UUID) emas, `slug` qo'ydik va u qaysi cheklovga (64 belgi) sig'ishi kerak?
- **Holat:** needs review

## 2026-12-15 — Advisory lock, trigger va "ikki qavatli" himoya
- **Faza / stage:** 4 (Build, stage-3, F51 ichki rasmlar)
- **Qaror / vaziyat:** Do'konga 6 tagacha rasm. Ilova yuklashdan oldin sanaydi, keyin tranzaksiya ichida `pg_advisory_xact_lock` bilan shu do'kon yuklashlarini navbatga qo'yib, yana sanaydi. Bazadagi `store_photos_guard` trigger ham 6 dan oshishga, do'konning o'zini o'zi tasdiqlashiga va rasmni boshqa do'konga ko'chirishga yo'l qo'ymaydi.
- **Nega:** Ikki so'rov bir vaqtda "5 ta bor, yana 1 ta mumkin" deb o'ylasa, 7 ta bo'lib qoladi (race condition). Qulf ularni ketma-ket qiladi. Odatda `SELECT ... FOR UPDATE` bilan qator qulflanadi, lekin do'konchi `stores` qatorini qulflay olmaydi: RLS bo'yicha uni faqat markaz o'zgartira oladi. Advisory lock — jadvalga bog'liq bo'lmagan "kalit" (do'kon id'sidan hisoblangan son), tranzaksiya tugaganda o'zi bo'shaydi. Trigger esa ilovadagi xato yoki to'g'ridan-to'g'ri SQL so'rov qoidani buzmasligi uchun ikkinchi qavat.
- **Muqobil:** Faqat ilovada tekshirish — parallel yuklashda limit buziladi (testda 8 ta parallel yuklash bilan tekshirildi). `SERIALIZABLE` izolyatsiya — ishlaydi, lekin xato bo'lsa qayta urinishni yozish kerak.
- **Tekshiruv savoli:** Agar trigger bo'lmasa-yu, faqat advisory lock bo'lsa, qaysi holatda 6 dan ortiq rasm paydo bo'lishi mumkin?
- **Holat:** needs review

## 2026-12-15 — RBAC: "tur" enum'da, ruxsatlar jadvalda (rollar konstruktori)
- **Faza / stage:** 4 (Build, stage-4 E1, F48)
- **Qaror / vaziyat:** `users.role` endi faqat tur: superadmin, staff yoki tenant. Staff nima qila olishini `roles` jadvalidagi qator belgilaydi: har bo'lim uchun none, view yoki edit. Eski content_manager va analyst ikkita ichki rol bo'lib qoldi, ruxsatlari avvalgidek. Rol qatori har so'rovda o'qiladi.
- **Nega:** Har yangi rol uchun enum'ga qiymat qo'shish migratsiya talab qiladi, ya'ni dasturchi kerak bo'ladi — F48 aynan shuni taqiqlaydi. RLS faqat "markaz xodimimi yoki yo'q" degan savolni beradi, shuning uchun baza siyosatlari o'zgarmadi. Ruxsat tekshiruvi bitta toza funksiyada (`src/lib/permissions.ts`); u noma'lum qiymatni "none" deb oladi: xato yozilgan ruxsat hech narsani ochmaydi (deny by default).
- **Muqobil:** Erkin matnli ruxsatlar ro'yxati (`"stores.edit"`). Moslashuvchan, lekin xato yozilgan nom jim turib hech narsa bermaydi va UI'da ro'yxat qilib ko'rsatib bo'lmaydi.
- **Tekshiruv savoli:** Superadmin "Marketing" rolida xaritani "view" dan "edit" ga o'zgartirdi. Shu roldagi xodim yangi huquqni qachon oladi, qayta kirishi kerakmi? Xodimning rolini boshqa rolga almashtirsak-chi?
- **Holat:** needs review

## 2026-12-15 — Hisobni o'chirmaslik, kirishni o'chirish (soft disable)
- **Faza / stage:** 4 (Build, stage-4 E2, F48)
- **Qaror / vaziyat:** Superadmin xodimni o'chirmaydi, "Kirishni o'chirish" tugmasini bosadi. Bazada `users.disabled_at` yoziladi: kirish "noto'g'ri parol" javobini oladi, ochiq sessiyalar trigger orqali shu zahoti o'chadi. "Kirishni qaytarish" esa hisobni avvalgidek tiklaydi.
- **Nega:** Audit log "kim nima qildi" deb `actor_id` ga ishora qiladi. Hisob o'chirilsa, bu iz uziladi. O'chirilgan hisobning javobi noto'g'ri parol bilan bir xil, shuning uchun begona odam bu email bazada borligini bilib ololmaydi (account enumeration).
- **Muqobil:** Haqiqiy DELETE. Sodda, lekin tarix va 2FA ma'lumotlari yo'qoladi, adashib o'chirilgan hisobni qaytarib bo'lmaydi.
- **Tekshiruv savoli:** Nega o'chirilgan hisob kirmoqchi bo'lganda "hisobingiz bloklangan" demaymiz, "noto'g'ri parol" bilan bir xil javob beramiz?
- **Holat:** needs review

## 2026-12-15 — Taklif havolasi: tokenning faqat xeshi saqlanadi
- **Faza / stage:** 4 (Build, stage-4 E3)
- **Qaror / vaziyat:** Taklif havolasidagi token 32 baytli tasodifiy qiymat. Bazada uning o'zi emas, faqat SHA-256 xeshi saqlanadi. Havolani ochish hech narsani o'zgartirmaydi: hisobni tugma yaratadi, taklif qatori `FOR UPDATE` bilan bloklanadi, shuning uchun havola faqat bir marta ishlaydi.
- **Nega:** Baza yoki zaxira nusxasi sizib chiqsa ham, xeshdan havolani tiklab bo'lmaydi. Parolni sekin xeshlaymiz (scrypt), chunki odam o'ylagan parolni taxmin qilish mumkin; 32 baytli tasodifiy tokenni taxmin qilib bo'lmaydi, shuning uchun tez SHA-256 yetarli. GET so'rovda hisob yaratilmaydi: Telegram kabi ilovalar havolani oldindan ochib ko'radi va uni ishlatib yuborardi.
- **Muqobil:** Tokenni ochiq saqlash yoki vaqtinchalik parol berish: soddaroq, lekin bazani o'qigan har kim xodim bo'la oladi, parol esa chatda qoladi.
- **Tekshiruv savoli:** Nega parolni sekin (scrypt), taklif tokenini esa tez (SHA-256) xeshlash yetarli?
- **Holat:** needs review

## 2026-12-16 — Muddat tugashini "jadval" emas, RLS hal qiladi
- **Faza / stage:** 4 (Build, stage-4 A)
- **Qaror / vaziyat:** Aksiya oxirgi kuni tugagach saytdan o'zi yo'qoladi. Buni har kecha statusni o'zgartiradigan job emas, bazaning o'qish qoidasi (RLS) qiladi: tashrif buyuruvchi faqat `now()` aksiya sanalari ichida bo'lgan qatorni ko'radi.
- **Nega:** Job to'xtab qolsa, eski aksiya saytda qolib ketardi. Qoida bazada bo'lsa, ilovadagi xato yoki to'xtagan worker ham uni chetlab o'tolmaydi. Kunlar Toshkent vaqtida butun kun: do'konchi "31-gacha" deb o'ylaydi, soat bilan emas.
- **Muqobil:** pg-boss job bilan `hidden` qilish — qo'shimcha harakatlanuvchi qism.
- **Tekshiruv savoli:** Nega muddati o'tgan aksiyani yashirishni job emas, RLS siyosatiga topshirdik? Job to'xtasa nima bo'lardi?
- **Holat:** needs review

## 2026-12-16 — Host sarlavhasi va server action redirect
- **Faza / stage:** 4 (Build, stage-4 A)
- **Qaror / vaziyat:** Admin'da yangi do'kon yaratilgach sayt sahifasi ("do'kon topilmadi") ochilardi. Sabab: Next redirect sahifasini ichki so'rov bilan chizadi, unda `Host` = Node serverning o'zi, haqiqiy host faqat `X-Forwarded-Host` da. Proxy endi avval shuni o'qiydi.
- **Nega:** Taxmin qilmasdan, proxy'ga vaqtincha log qo'yib, ikkala sarlavhani ko'rib isbotladik. URL to'g'ri bo'lsa ham sahifa matnini tekshirish kerak ekan.
- **Muqobil:** absolyut URL bilan redirect (sinab ko'rildi, ishlamadi) yoki har formada mijoz tomonda navigatsiya.
- **Tekshiruv savoli:** Production'da nega nginx `X-Forwarded-Host` ni o'zi yozishi shart?
- **Holat:** needs review

## 2026-12-16 — Limitni kod emas, baza ushlab turadi (race condition)
- **Faza / stage:** 4 (Stage 4 B, promokodlar)
- **Qaror / vaziyat:** Promokod limiti (masalan 3 marta) TypeScript'da "uses < max_uses" deb tekshirilmaydi; ishlatish qatori qo'shilganda trigger kod qatorini qulflaydi (`FOR UPDATE`), tekshiradi va `uses` ni oshiradi; CHECK `uses <= max_uses` oxirgi himoya.
- **Nega:** Ikki kassir bir soniyada bir kodni yozsa, ikkala so'rov ham "2 ta ishlatilgan, 3 limit" ni ko'radi va ikkalasi o'tadi — limit 4 bo'lib qoladi. Bu "race condition". Qulf so'rovlarni navbatga qo'yadi: ikkinchisi birinchisi tugashini kutadi va yangilangan sonni ko'radi. Test: 10 ta parallel so'rov, limit 3 → aynan 3 tasi o'tdi.
- **Muqobil:** Ilovada tekshirish (oddiy, lekin parallelda buziladi) yoki `UPDATE ... SET uses = uses + 1 WHERE uses < max_uses` bitta so'rov (bu ham to'g'ri, lekin ishlatish qatori bilan birga atomik bo'lishi uchun trigger qulayroq).
- **Tekshiruv savoli:** Nega "avval sanab ko'r, keyin yoz" usuli ikki kassirda limitni buzadi?
- **Holat:** needs review

## 2026-12-16 — SECURITY DEFINER trigger: boshqa do'konning qatorini o'zgartirish
- **Faza / stage:** 4 (Stage 4 B)
- **Qaror / vaziyat:** Markaz promokodini do'kon kassiri ishlatganda `uses` oshmadi: RLS do'konga markaz qatorini yangilashga ruxsat bermaydi va UPDATE jimgina 0 qatorga tegdi. Trigger funksiyasi `SECURITY DEFINER` (egasi huquqi bilan) va `SET search_path` bilan qilindi.
- **Nega:** Do'kon markaz kodini o'zgartira olmasligi kerak (foizni 90 ga ko'tarib qo'ymasin), lekin hisoblagich oshishi kerak. Trigger faqat bitta aniq ishni qiladi, shuning uchun unga keng huquq berish xavfsiz; `search_path` qotirilmasa, kimdir o'z sxemasida bir xil nomli funksiya qo'yib uni aldashi mumkin.
- **Muqobil:** Do'konga markaz kodlarini yangilash huquqini berish (keyin do'kon chegirmani o'zgartirib qo'yishi mumkin) yoki ishlatishni faqat markaz serveri orqali qilish.
- **Tekshiruv savoli:** RLS UPDATE ni rad etganda nega xato chiqmaydi va buni qanday test bilan ushlaymiz?
- **Holat:** needs review

## 2026-12-16 — QR: bosilgan havola o'zgarmasligi kerak (redirect qatlami)
- **Faza / stage:** 4 (Stage 4 C–D, QR nuqtalar)
- **Qaror / vaziyat:** Stikerga xarita manzili emas, qisqa `/q/<code>` havolasi bosiladi. Server skanerni yozadi va keyin xaritaga ("Siz shu yerdasiz" bilan) yoki botga yo'naltiradi (302 redirect).
- **Nega:** Stiker devorga yopishtirilgandan keyin uni o'zgartirib bo'lmaydi, lekin xarita, zona, til va maqsad (sayt/bot) o'zgaradi. O'rtadagi redirect qatlami "qayerga" degan savolni serverda qoldiradi. Bonus: har skaner shu yerda hisoblanadi. Hisob 10 daqiqada bir marta (bir odam qayta-qayta yangilasa son shishmasin), IP saqlanmaydi.
- **Muqobil:** To'g'ridan-to'g'ri `/uz/map?from=...` bosish — oddiy, lekin zona ko'chsa stikerni qayta chop etish kerak, tilni stiker tanlaydi va hisob yo'q.
- **Tekshiruv savoli:** Nega skanerni xarita sahifasi ochilganda emas, `/q/` redirectda hisoblaymiz?
- **Holat:** needs review

## 2026-12-20 — Mustaqil review nima uchun kerak
- **Faza / stage:** 4 (Stage 4, reliz oldidan)
- **Qaror / vaziyat:** Kodni yozgan sessiya emas, alohida agent diffni o'qidi (xulosani emas, kodni berdik). 9 ta topilma: masalan, QR skanerni IP bo'yicha sanash savdo markazi Wi-Fi da hamma odamni bitta deb sanardi; `SET app.promo_redeeming='on'` ni har qanday sessiya yoza oladi, demak u ruxsat emas.
- **Nega:** Kod muallifi o'z taxminlarini ko'rmaydi ("IP = bitta odam", "GUC = bizning bayroq"). Testlar ham shu taxminlar bilan yozilgan, shuning uchun ular o'tadi. Yangi ko'z boshqa savol beradi.
- **Muqobil:** Faqat testlarga ishonish (taxminlarni tekshirmaydi) yoki inson review (eng yaxshisi, lekin hozir dasturchi yolg'iz).
- **Tekshiruv savoli:** Nega `current_setting('app.promo_redeeming')` ni tekshirish xavfsizlik uchun yetarli emas edi?
- **Holat:** needs review

## 2026-12-20 — Qurilma (ekran) qanday "kiradi": juftlash kodi va token
- **Faza / stage:** 4 (Stage 5 A)
- **Qaror / vaziyat:** Kiosk odam emas, parol yoki 2FA kiritadigan hech kim yo'q. Admin "Juftlash" ni bosadi, 15 daqiqalik 8 raqamli kod chiqadi; qurilmada `ekran.` sahifasiga kod yoziladi va qurilma tasodifiy token oladi (httpOnly cookie). Bazada kod ham, token ham faqat xesh (SHA-256) bo'lib saqlanadi. "Uzish" tokenni darhol bekor qiladi.
- **Nega:** Token = kalit. Uni bazada ochiq saqlasak, baza nusxasi tarqalsa har kim ekran bo'lib kira oladi; xesh bilan esa kalitni qayta tiklab bo'lmaydi. Kod qisqa (8 raqam) bo'lgani uchun u faqat 15 daqiqa va bir marta ishlaydi va urinishlar soni cheklangan (rate limit) — 10^8 variantni shu vaqtda tanlab bo'lmaydi.
- **Muqobil:** Har qurilmaga xodim akkaunti va parol (jamoat joyidagi ekranda parol; 2FA mumkin emas) yoki uzoq muddatli imzolangan JWT (bekor qilib bo'lmaydi, buning uchun baribir jadval kerak).
- **Tekshiruv savoli:** Nega tokenning o'zini emas, faqat uning xeshini bazada saqlaymiz, va nega parol uchun ishlatadigan sekin xesh (argon2) bu yerda shart emas?
- **Holat:** needs review

## 2026-12-20 — Service Worker: internet uzilganda ham ishlaydigan ekran
- **Faza / stage:** 4 (Stage 5 B)
- **Qaror / vaziyat:** Ekran sahifasi `screen-sw.js` Service Worker ni o'rnatadi. U brauzer va server orasida turadi va har so'rov uchun qoida tanlaydi: reklama fayllari "kesh-birinchi" (fayl hech qachon o'zgarmaydi), sahifa va pleylist "tarmoq-birinchi" (yangisi bo'lsa yangisi, uzilsa oxirgi saqlangani). Pleyer keyingi reklamani oldindan yuklab, joriysining ustiga qo'yadi, shuning uchun almashishda qora kadr yo'q.
- **Nega:** Savdo markazi Wi-Fi uzilishi mumkin, lekin ekran qorayib qolmasligi kerak (F36). Production build da tekshirildi: server o'chirilganda reklama aylanaverdi, sahifani qayta yuklaganda ham keshdan ochildi.
- **Muqobil:** Faqat brauzerning oddiy HTTP keshi (offline qayta yuklashda sahifa ochilmaydi) yoki maxsus kiosk ilova (Stage 5 B3 da, #59).
- **Tekshiruv savoli:** Nega reklama fayllari uchun "kesh-birinchi", pleylist uchun esa "tarmoq-birinchi" tanladik? Teskarisi bo'lsa nima bo'lardi?
- **Holat:** needs review

## 2026-12-20 — Kun jadvali: vaqt zonasi va hafta kunlari bitmask
- **Faza / stage:** 4 (Stage 5 B2)
- **Qaror / vaziyat:** Pleylistning har bir joyiga soat oralig'i (masalan 08:00–12:00) va hafta kunlari beriladi. Kunlar bitta sonda saqlanadi: har kun bitta bit (dushanba = 1, seshanba = 2, … yakshanba = 64; hammasi = 127). Ekran jadvalni o'zi, har almashishda, Toshkent soati (UTC+5) bo'yicha tekshiradi; 22:00–02:00 kabi oraliq boshlangan kuniga tegishli.
- **Nega:** Jadval qurilmada tekshirilsa, internet uzilganda ham to'g'ri ishlaydi. Qurilmaning "vaqt zonasi" sozlamasiga emas, faqat UTC soatiga tayanamiz: noto'g'ri zonaga qo'yilgan kiosk kechki reklamani ertalab ko'rsatmaydi. O'zbekistonda yozgi vaqt yo'q, shuning uchun doimiy +5 soat yetarli. Almashish tezligi `performance.measure` bilan o'lchanadi (median 0.4 ms).
- **Muqobil:** Har kun uchun alohida ustun (7 ta boolean) — o'qish oson, lekin ko'proq ustun; brauzerning `Intl` vaqt zonasi — qurilma sozlamasiga bog'liq.
- **Tekshiruv savoli:** `days = 0b0011111` (31) qaysi kunlarni bildiradi? Juma kuni 23:00 dagi 22:00–02:00 oralig'i qaysi kunning belgisi bilan tekshiriladi, shanba 01:00 dagisi-chi?
- **Holat:** needs review

## 2026-12-20 — Kiosk: ekrandagi klaviatura va "tegilmasa qaytish" taymeri
- **Faza / stage:** 4 (Stage 5 C)
- **Qaror / vaziyat:** Kiosk qulflangan sensorli ekran: unda jismoniy klaviatura yo'q, OS klaviaturasi esa kiosk rejimida chiqmasligi mumkin. Shuning uchun qidiruvga o'zimizning tugmali klaviaturamiz (lotin va kirill) qo'yildi. Qidiruv kaliti kirillni lotinga o'giradi, shuning uchun "шарқ" ham, "sharq" ham bir do'konni topadi. 60 soniya tegilmasa kiosk reklamaga qaytadi: har `pointerdown`/`keydown` da taymer qaytadan boshlanadi. Tinglovchi `capture: true` bilan qo'yilgan, shuning uchun xarita ichidagi tegishlar ham hisobga olinadi (ular o'zi `stopPropagation` qilsa ham).
- **Nega:** Kioskdan keyingi odam oldingisining qidiruvini ko'rmasligi va ekran reklamaga qaytishi kerak (#78, buyurtmachi: 60 s). Xarita va marshrut kodi sayt bilan bitta (`PublicMap` + `kiosk` prop), ikki nusxa yo'q.
- **Muqobil:** OS klaviaturasi (har OS da har xil, #61 javobsiz); kiosk uchun alohida xarita sahifasi (kod ikki marta yoziladi).
- **Tekshiruv savoli:** Nega taymer tinglovchisi `capture: true` bilan qo'yilgan? Kiosk QR kodi nega `ekran.` emas, sayt manziliga olib boradi?
- **Holat:** needs review

## 2026-12-20 — Statistika: hodisalar emas, soatlik hisoblagichlar; yozish faqat SQL funksiya orqali
- **Faza / stage:** 4 (Stage 5 D)
- **Qaror / vaziyat:** Har reklama ko'rsatilishini alohida qator qilib yozmaymiz, (kun, soat, ekran, tur, reklama, do'kon) bo'yicha hisoblagichni oshiramiz: `INSERT … ON CONFLICT DO UPDATE SET count = count + n`. Qurilma hisobni localStorage da yig'ib, minutiga bir marta yuboradi. Jadvalga ilova roli to'g'ridan-to'g'ri yoza olmaydi (RLS da yozish siyosati yo'q); yozish faqat `SECURITY DEFINER` funksiyalar orqali, ular o'zi tekshiradi (qurilma faqat o'zi uchun, QR faqat faol kiosk va e'lon qilingan do'kon uchun).
- **Nega:** 30 ekran × ~9 000 ko'rsatish = kuniga ~270 000 qator bo'lardi; soatlik hisoblagich bir necha ming qator. Hisobot savollari (kun, reklama, ekran, do'kon) baribir yig'indi so'raydi. Funksiya orqali yozish — "kim nima yoza oladi" qoidasini bazaning o'zida ushlaydi.
- **Muqobil:** Har hodisa alohida qator (oddiy, lekin katta va sekin hisobot); ochiq INSERT siyosati (istalgan qurilma boshqa ekran nomidan yoza olardi).
- **Tekshiruv savoli:** Nega qurilma hisobini darhol emas, minutiga bir marta va localStorage orqali yuboradi? `screen_stat_add()` ga ekran id si nega parametr qilib berilmaydi?
- **Holat:** needs review

## 2026-12-20 — Mustaqil review: "qurilma tokeni o'g'irlansa nima bo'ladi?"
- **Faza / stage:** 4 (Stage 5, reliz oldidan)
- **Qaror / vaziyat:** Releasedan oldin kodni yangi agent ko'rib chiqdi (unga xulosamiz emas, kod berildi). Kritik xato topilmadi, lekin ikki o'rta xato bor edi: (1) QR havolada umumiy limit (kiosk) manzil limitidan oldin tekshirilgani uchun bitta manzil butun kiosk limitini yeb qo'yardi; (2) ulangan qurilma istalgan reklamaga millionlab "ko'rsatish" yozishi mumkin edi. Tuzatish: avval tor limit (manzil), keyin umumiy; bazada qurilma faqat o'z pleylistidagi reklamani hisoblaydi va bir soatlik hisob jismonan mumkin bo'lgandan (har 3 s da bitta = 1200) oshmaydi.
- **Nega:** Xavfsizlikda "kim kira oladi"dan tashqari "kirgan odam qancha zarar qila oladi" ham so'raladi. Token o'g'irlanishi mumkin (kiosk ommaviy joyda turadi), shuning uchun zarar chegarasi bazaning o'zida bo'lishi kerak.
- **Muqobil:** QR havolani HMAC bilan imzolash — QR ochiq ekranda turadi, nusxa olingan havola baribir qayta ishlaydi; foydasi kam.
- **Tekshiruv savoli:** Ikki limit `&&` bilan birlashtirilganda nega tor limit birinchi turishi kerak? Ekranni o'chirib-yoqish nega eski tokenlarni qaytarmasligi kerak?
- **Holat:** needs review

## 2026-12-20 — Kiosk qobig'i: "bloklash" emas, "yo'q qilish"
- **Faza / stage:** 4 (Stage 5 B3)
- **Qaror / vaziyat:** Kiosk Ubuntu 24.04 **Server** ustida: ish stoli umuman o'rnatilmaydi, systemd `cage` (bitta oynali kompozitor) ichida Chromium `--kiosk` ni ishga tushiradi. Ctrl+Alt+T va sozlamalar bloklanmaydi — ular yo'q. Chromium siyosati faqat ekran domenini ochadi; brauzer yiqilsa systemd 3 s da qayta ochadi, qotib qolsa watchdog, butun tizim qotsa apparat watchdog qayta yuklaydi.
- **Nega:** Bloklash ro'yxati hech qachon to'liq bo'lmaydi (har yangilanishda yangi tugma chiqishi mumkin); o'rnatilmagan dastur ochilmaydi. Bu "hujum yuzasini kamaytirish" (attack surface reduction) deyiladi.
- **Muqobil:** Ubuntu Desktop + GNOME sozlamalarini birma-bir o'chirish; Porteus Kiosk (tayyor, lekin sozlamasi bizning repoda emas, masofaviy boshqaruvi pullik); Tauri 2 qobig'i (periferiya yo'q, foydasi yo'q).
- **Tekshiruv savoli:** Nega Chromium `--incognito` bilan ishga tushirilmaydi? `Restart=always` va watchdog timer qanday holatlarni alohida ushlaydi?
- **Holat:** needs review

## 2026-12-20 — Bot bazaga emas, ichki API ga boradi; ruxsat har so'rovda qayta o'qiladi
- **Faza / stage:** 4 (Stage 6)
- **Qaror / vaziyat:** Telegram bot alohida servis (Node + grammY). Unda `DATABASE_URL` yo'q: u web ilovaning `/api/internal/bot/*` yo'liga servis tokeni bilan murojaat qiladi. Ijarachi botni kabinetdagi bir martalik havola bilan ulaydi; lekin bog'lanishda "ruxsatlar" saqlanmaydi — har `/mystore` da akkaunt, do'kon a'zoligi va `store_permissions` bazadan qayta o'qiladi.
- **Nega:** "Eng kam huquq" (least privilege): bot konteyneri buzilsa ham, unda baza paroli yo'q, faqat bir nechta tor so'rov qila oladi. Ruxsatni keshlamaslik — ijarachi olib tashlansa, keyingi so'rov darhol rad etiladi (S20), "eski ruxsat" muammosi yo'q.
- **Muqobil:** Bot to'g'ridan-to'g'ri Postgres ga (tez, lekin parol botda); bog'lanishda ruxsatlarni saqlash (tez, lekin olib tashlangan ijarachi botda ishlashda davom etadi).
- **Tekshiruv savoli:** Webhook so'rovi haqiqatan Telegramdan kelganini bot qanday biladi? Nega ulash kodi 8 raqam emas, 24 belgili tasodifiy satr?
- **Holat:** needs review

## 2026-12-20 — Analitika: "kim" emas, "nechta" ni saqlaymiz
- **Faza / stage:** 4 (Stage 7 A)
- **Qaror / vaziyat:** Saytda hodisalar (sahifa, qidiruv, do'kon kartochkasi, aloqa bosish) soatlik hisoblagichlarga yoziladi: `site_stats` qatori "shu soatda, shu manbadan, shu do'kon uchun N marta" degani. Brauzer `/api/e` ga kichik JSON yuboradi (`sendBeacon`), server faqat `site_stat_add()` (SECURITY DEFINER) orqali yozadi.
- **Nega:** Shaxsiy ma'lumot saqlanmasa, uni o'g'irlab ham, sotib ham bo'lmaydi; cookie banneri ham kerak emas. Hisoblagich jadvali kichik qoladi (bir yilda yuz minglab qator, millionlab emas). Brauzerdan yuborish — chunki sahifalar keshlanadi va oldindan yuklanadi (prefetch), server render sonini sanash odamlarni emas, robot va prefetch ni sanaydi. Manba yopiq ro'yxat: har xil `utm_source` yangi qator qo'sha olmaydi ("cardinality" hujumi).
- **Muqobil:** Google Analytics / Yandex Metrica (tez, lekin ma'lumot uchinchi tomonga ketadi, reklama bloklovchilar to'sadi); har hodisa uchun bitta qator (aniqroq, lekin katta va shaxsiy ma'lumotga yaqin).
- **Tekshiruv savoli:** Nega qidiruv so'zida 5 ta raqam bo'lsa u saqlanmaydi? Nega `/api/e` har doim 204 qaytaradi, hatto hodisa sanalmagan bo'lsa ham?
- **Holat:** needs review

## 2026-12-20 — SEO asoslari: robots.txt, sitemap, hreflang, JSON-LD
- **Faza / stage:** 4 (Stage 7 C)
- **Qaror / vaziyat:** `robots.txt` qidiruv robotiga qayerga kirish mumkinligini aytadi (sayt — ha; admin, kabinet, ekran — yo'q). `sitemap.xml` — saytdagi barcha muhim sahifalar ro'yxati (3 til). `hreflang` — "bu sahifaning ruscha nusxasi mana bu" degan belgi. JSON-LD — sahifadagi ma'lumotni (do'kon nomi, telefon, ish vaqti) mashina o'qiydigan shaklda beradi, Google uni qidiruv natijasida ko'rsatishi mumkin.
- **Nega:** Bitta ilova 4 ta hostga xizmat qiladi, shuning uchun robots.txt host ga qarab javob beradi. Kanal havolalari (Instagram va h.k.) `.env` dan so'rov paytida o'qiladi — bitta Docker image har xil sozlama bilan ishlaydi.
- **Muqobil:** Next ning `robots.ts`/`sitemap.ts` fayllari (oddiyroq, lekin hamma host uchun bitta javob va build paytida qotadi).
- **Tekshiruv savoli:** Nega admin.<domen>/robots.txt `Disallow: /` qaytaradi, axir admin baribir parol bilan himoyalangan? JSON-LD da nega `<` belgisi `\u003c` ga almashtiriladi?
- **Holat:** needs review

## 2026-12-20 — Deploy rejasi: "yozib qo'yish" emas, "lokal sinab ko'rish"
- **Faza / stage:** 4 (Stage 7 D)
- **Qaror / vaziyat:** Server yo'q, lekin deploy qismlari lokal ishga tushirib tekshirildi: Docker image (standalone Next), Caddy (HTTPS proxy), zaxira (`pg_dump` + `age` shifrlash) va tiklash mashqi (`restore-check.sh`).
- **Nega:** Hech kim ishga tushirib ko'rmagan yo'riqnoma — taxmin. Zaxira ochiq kalit bilan shifrlanadi: serverda faqat ochiq kalit, shaxsiy kalit oflayn — server o'g'irlansa ham zaxiralar ochilmaydi. "Tiklab ko'rilmagan zaxira — zaxira emas": oyiga bir marta tiklash mashqi. Docker ochiq portlarni `ufw` dan chetlab o'tadi, shuning uchun baza umuman port ochmaydi va internetga chiqmaydigan ichki tarmoqda turadi.
- **Muqobil:** nginx + certbot; shifrsiz zaxira; boshqariladigan (managed) baza.
- **Tekshiruv savoli:** Nega serverda zaxiraning shaxsiy kaliti saqlanmaydi? Migratsiyani nega web konteyner ishga tushganda emas, alohida `tools` bilan yuritamiz?
- **Holat:** needs review

## 2026-12-20 — Mustaqil review: "eng kam huquq" va "xato bo'lsa hech narsani buzma"
- **Faza / stage:** 4 (Stage 7 E)
- **Qaror / vaziyat:** Yangi agent Stage 7 kodini ko'rib chiqdi va 2 ta jiddiy xato topdi: (1) sxema egasining paroli doimiy ishlaydigan web konteynerda turgan edi; (2) zaxira skriptida `pipefail` yo'q edi — `pg_dump` yiqilsa ham bo'sh "zaxira" yozilib, eskilarini o'chirib yuborishi mumkin edi. Ikkalasi tuzatildi va sinab ko'rildi.
- **Nega:** "Eng kam huquq" (least privilege): har konteyner faqat o'ziga kerak bo'lgan sirni oladi — sayt buzilsa ham, hujumchi sxemani o'zgartira olmaydi. Zaxirada: shell da `a | b` qatorining natijasi faqat oxirgi buyruqniki; `pipefail` bo'lmasa birinchisining xatosi yo'qoladi. Shuning uchun: o'lchamni tekshir, faqat muvaffaqiyatdan keyin o'chir, oxirgi 7 tasini doim qoldir.
- **Muqobil:** Hammasini bitta `.env` da saqlash (oddiy, lekin bitta xato hammasini ochadi); zaxirani tekshirmasdan o'chirish (oddiy, lekin bir hafta jim xato = zaxirasiz qolish).
- **Tekshiruv savoli:** `false | cat` buyrug'i `pipefail` siz va bilan qanday exit kod qaytaradi va bu zaxira uchun nega muhim?
- **Holat:** needs review


## 2026-12-21 — To'lov kaliti: envelope shifrlash va "qayta tasdiqlash" (step-up)
- **Faza / stage:** 4 (Stage 8 A)
- **Qaror / vaziyat:** Do'konning merchant kaliti bazada ochiq yozilmaydi. Har kalit o'zining tasodifiy "ma'lumot kaliti" bilan AES-256-GCM da shifrlanadi, u kalit esa `.env` dagi master kalit bilan shifrlanadi ("konvert ichida konvert"). Kalitni qo'shish, faollashtirish yoki bekor qilish uchun parol yetmaydi — 2FA ilovasidagi yangi kod so'raladi.
- **Nega:** Baza zaxirasi o'g'irlansa ham kalitlar ochilmaydi (master kalit bazada yo'q). AAD (qo'shimcha ma'lumot) shifrni do'kon va provayderga bog'laydi: bir do'kon qatorini boshqasiga ko'chirsa, ochilmaydi. Sessiya o'g'irlansa ham, 2FA kodisiz kalit almashmaydi — pulni o'z hisobiga burib bo'lmaydi.
- **Muqobil:** ochiq ustun (oddiy, lekin bitta zaxira = hamma do'kon kaliti); bulut KMS (eng yaxshi, lekin O'zbekistonda yo'q va qo'shimcha bog'liqlik).
- **Tekshiruv savoli:** Master kalitni almashtirish uchun nega `master_key_id` ustuni kerak? Agar `PAYMENT_MASTER_KEYS` yo'qolsa nima bo'ladi?
- **Holat:** needs review

## 2026-12-21 — Webhook: "kim yubordi?" va "ikki marta kelsa-chi?"
- **Faza / stage:** 4 (Stage 8 B, C, E)
- **Qaror / vaziyat:** Payme `Authorization` sarlavhasida do'kon kalitini yuboradi, Click esa MD5 imzo (`sign_string`) yuboradi. Do'kon URL dan olinadi, lekin uni faqat to'g'ri kalit isbotlaydi. Har tranzaksiya ID `UNIQUE`, bitta to'lovga bitta ochiq tranzaksiya (qisman unique indeks) — takroriy yoki parallel webhook ikki marta pul yozmaydi. ATMOS uchun esa serverimiz o'zi ATMOS dan so'raydi.
- **Nega:** Webhook — internetdagi ochiq manzil; uni hamma chaqira oladi. Provayderlar javob kelmasa qayta yuboradi, shuning uchun bir xil so'rov ikki marta kelishi odatiy hol (idempotentlik). Brauzerdagi "to'lov muvaffaqiyatli" sahifasini soxtalashtirish oson, shuning uchun unga ishonilmaydi.
- **Muqobil:** faqat IP ro'yxati (IP lar o'zgaradi, yetarli emas); dastur kodida "avval bormi?" tekshiruvi (ikki parallel so'rov ikkalasi ham "yo'q" deb ko'radi — shuning uchun baza indeksi).
- **Tekshiruv savoli:** Nega "bitta to'lovga bitta ochiq tranzaksiya" qoidasini kodda emas, bazada (unique indeks) yozdik?
- **Holat:** needs review

## 2026-12-21 — Ombor: jurnal (ledger) va "oxirgi dona" muammosi
- **Faza / stage:** 4 (Stage 9)
- **Qaror / vaziyat:** Qoldiq bitta raqam sifatida tahrirlanmaydi. Har o'zgarish `stock_movements` jurnaliga yangi qator bo'lib qo'shiladi (kirim +5, sotuv −1, reviziya −2 "sabab: singan"). Joriy qoldiq (`stock_levels`) faqat bazadagi trigger bilan yangilanadi va `CHECK` qoidasi uni minusga tushirmaydi.
- **Nega:** Ikki kassa bir soniyada oxirgi ko'ylakni sotsa, "o'qi → ayir → yoz" usulida ikkalasi ham "1 ta bor" deb ko'radi (race condition). Bazada qator qulfi (row lock) va CHECK bo'lsa, ikkinchisi xato oladi — test bilan tekshirildi. Jurnal esa "3 ta ko'ylak qayerga ketdi?" savoliga kim, qachon, nega deb javob beradi.
- **Muqobil:** `products.quantity` ustuni (oddiy, lekin tarix yo'q va parallel sotuvda yo'qolgan yangilanishlar); har safar jurnalni yig'ib hisoblash (sekin).
- **Tekshiruv savoli:** Nega reviziyada farqni ilovada emas, `stock_count()` funksiyasida hisoblaymiz? "Bron" (reserved) nima uchun alohida ustun?
- **Holat:** needs review

## 2026-12-21 — SMS kod bilan kirish: "kod yuborish" tugmasi ham hujum nuqtasi
- **Faza / stage:** 4 (Stage 10 A)
- **Qaror / vaziyat:** Xaridor telefon raqami va 6 xonali SMS kod bilan kiradi. Kod bazada ochiq emas — HMAC (kalit bilan xesh) bo'lib turadi, 5 daqiqa yashaydi, 5 marta xato kiritilsa yopiladi, bir marta ishlaydi. Kod yuborish limitli: bir raqamga 10 daqiqada 3 ta, bir IP ga soatiga 10 ta, butun saytga soatiga 300 ta.
- **Nega:** Har SMS pul turadi. Limitsiz "kod yuborish" ni bot minglab raqamlarga bosib, SMS hisobini bo'shatadi (SMS pumping). Urinish sonini avval bazada atomar oshirib, keyin solishtiramiz — aks holda bir vaqtda kelgan 100 ta so'rov hammasi "4-urinish" deb o'ylaydi.
- **Muqobil:** faqat Telegram orqali kirish (hamma xaridorda yo'q); email + parol (bu yerda kam ishlatiladi, parollar qayta ishlatiladi).
- **Tekshiruv savoli:** Nega urinishlar soni `UPDATE ... WHERE attempts < 5` bilan oshiriladi, `if (otp.attempts < 5)` tekshiruvi yetmaydimi?
- **Holat:** needs review

## 2026-12-21 — Bron (reservation) va savdo jurnali
- **Faza / stage:** 4 (Stage 10 C, D)
- **Qaror / vaziyat:** Buyurtma berilganda mahsulot "bron" qilinadi (ombor jurnalida `reserve`): onlayn to'lovga 15 daqiqa, olishda to'lashga 72 soat. Muddat o'tsa buyurtma bekor bo'ladi va bron qaytadi (`release`). Topshirilganda `fulfil` va `sales` jadvaliga bitta qator yoziladi — bu jadvalni ilova faqat qo'shadi, o'zgartira olmaydi. Olish kodi saqlanmaydi: buyurtma ID sidan maxfiy kalit bilan hisoblanadi.
- **Nega:** Bronsiz ikki xaridor oxirgi kurtka uchun pul to'laydi. Savdo jurnali — hisobot, KPI va qaytarishlarning yagona manbai; uni o'zgartirib bo'lmasa, hisobotni ham "to'g'rilab" bo'lmaydi.
- **Muqobil:** to'lovdan keyin bron (to'lov paytida kassada sotilib ketadi); kodni bazada saqlash (zaxira o'g'irlansa kodlar ham ketadi).
- **Tekshiruv savoli:** Xaridor 72 soat ichida kelmasa nima bo'ladi va buni qaysi skript bajaradi?
- **Holat:** needs review

## 2026-12-21 — Outbox naqshi (pattern): fiskal chek yo'qolmasligi uchun
- **Faza / stage:** 4 (Stage 11)
- **Qaror / vaziyat:** To'lov "to'landi" bo'lgan tranzaksiyaning o'zida `fiscal_receipts` jadvaliga qator yoziladi ("chiqish qutisi" — outbox). Click ga chekni keyin alohida ishchi (cron har 5 daqiqada) yuboradi; xato bo'lsa 1, 2, 4… daqiqadan keyin qayta urinadi, 8 urinishdan keyin "chiqmadi" bo'lib admin ro'yxatiga tushadi. Payme esa chekni o'zi chiqaradi — biz unga tovar qatorlarini (`detail`) beramiz va ularning yig'indisi to'lov summasiga aynan teng bo'lishi shart.
- **Nega:** Webhook ichida tashqi API ni chaqirsak va u sekin bo'lsa, Click to'lov so'rovini qayta yuboradi. Ikki alohida yozuv (avval to'lov, keyin chek) orasida server o'chsa, chek yo'qoladi — bitta tranzaksiya buni oldini oladi.
- **Muqobil:** webhook ichida darhol yuborish (oddiy, lekin ishonchsiz); alohida navbat xizmati (RabbitMQ va h.k. — kichik hajm uchun ortiqcha).
- **Tekshiruv savoli:** Chegirma uch qatorga taqsimlanganda nega "eng katta qoldiq" usuli kerak va oddiy yaxlitlash nimani buzadi?
- **Holat:** needs review

## 2026-12-21 — Kechiktirilgan (deferred) tekshiruv: pul to'langandan ko'p qaytmasligi
- **Faza / stage:** 4 (Stage 12)
- **Qaror / vaziyat:** Qaytarish summasini server hisoblaydi (chegirma qatorlarga taqsimlanadi, qism-qism qaytarishda "yig'ma jami" usuli). Baza esa tranzaksiya oxirida (COMMIT da) yana tekshiradi: qaytarish = qatorlari yig'indisi, har qator sotib olinganidan ko'p qaytmaydi, buyurtmaning barcha qaytarishlari savdo summasidan oshmaydi. Bir buyurtmaga ikki so'rov bir vaqtda kelsa, `pg_advisory_xact_lock` ularni navbatga qo'yadi.
- **Nega:** Qaytarish qatori va uning tovar qatorlari ikki alohida INSERT — oddiy trigger birinchi INSERT da hali qatorlarni ko'rmaydi. `DEFERRABLE INITIALLY DEFERRED` trigger hamma narsa yozilgandan keyin, commit oldidan ishlaydi.
- **Muqobil:** faqat serverda tekshirish (bitta xato — pul yo'qoladi); SERIALIZABLE izolyatsiya (hamma joyda qayta urinish kerak bo'ladi).
- **Tekshiruv savoli:** 100 000 so'mlik 3 dona tovar birma-bir qaytarilsa, nega har biriga `floor(100000/3)` emas, "yig'ma jami" farqi beriladi?
- **Holat:** needs review


## 2026-12-21 — Idempotentlik kaliti va PIN xeshi (kassa)
- **Faza / stage:** 4 (Stage 13)
- **Qaror / vaziyat:** Kassa ekrani har savat uchun bitta tasodifiy kalit (`crypto.randomUUID()`) yaratadi va "To'landi" bilan yuboradi. Bazada `(store_id, idem_key)` noyob indeksi bor: shu kalit bilan ikkinchi so'rov yangi sotuv yarata olmaydi — server birinchi sotuvni qaytaradi. Sotuvdan keyin kalit yangilanadi. Sotuvchi PIN i ochiq saqlanmaydi: tasodifiy "tuz" (salt) + scrypt xeshi; 5 xato — 15 daqiqa blok.
- **Nega:** Internet sekin bo'lsa kassir tugmani ikki marta bosadi yoki brauzer so'rovni qayta yuboradi — ikki sotuv, ombordan ikki marta ayiriladi. Tugmani o'chirish yetmaydi (kutish vaqti tugab qayta urinish bo'ladi). 4 xonali PIN atigi 10 000 variant — shuning uchun sekin xesh va urinish cheklovi ikkalasi ham kerak.
- **Muqobil:** faqat tugmani o'chirish; PIN ni oddiy SHA-256 bilan xeshlash (10 000 variantni bir zumda sinab chiqadi).
- **Tekshiruv savoli:** Agar kalitni har bosishda yangidan yaratsak (savat uchun emas), ikki marta bosish nima bo'lardi?
- **Holat:** needs review

## 2026-12-21 — CSV injection (formula injection) va eksport
- **Faza / stage:** 4 (Stage 14)
- **Qaror / vaziyat:** Savdo jurnali va mijozlar CSV faylida `=`, `+`, `-`, `@` (yoki tab) bilan boshlanadigan har bir matn katakchasi oldiga `'` qo'yiladi; sonlar son bo'lib qoladi. Fayl UTF-8 + BOM (Excel kirillni to'g'ri ko'rsatadi). Mijozlar eksporti faqat markaz ruxsati bilan, har yuklab olish audit jurnaliga yoziladi.
- **Nega:** Xaridor ismini `=HYPERLINK("http://yomon.uz","Bosing")` deb yozsa, do'kon egasi faylni Excelda ochganda bu formula ishlaydi — havola, ba'zan buyruq. Ma'lumot bizniki emas (xaridor yozgan), shuning uchun "tashqi matn — ma'lumot" qoidasi faylga ham tegishli.
- **Muqobil:** .xlsx kutubxonasi (qo'shimcha bog'liqlik, formulalar xavfi baribir bor); eksportsiz (F26 talab qiladi).
- **Tekshiruv savoli:** Nega telefon raqami `+998…` faylda `'+998…` bo'lib chiqadi va bu nima uchun maqbul?
- **Holat:** needs review

## 2026-12-22 — Demo (staging) server va production; ma'lumot qayerda saqlanadi
- **Faza / stage:** 5 (Ship), reja
- **Qaror / vaziyat:** Faza 5 to'rt qismga bo'lindi: 5A serversiz tayyorgarlik, 5B faqat namunaviy ma'lumotli demo server, 5C buyurtmachining production serveri, 5D birinchi hafta kuzatuv. Hosting bo'yicha tavsiya: Toshkentdagi VPS (taklif, qaror #88, #95 da).
- **Nega:** Production buyurtmachi javobini (#88, #36, #10) kutyapti, lekin deploy hujjati hech qachon haqiqiy serverda sinalmagan — sinalmagan hujjat taxmin xolos. Demo server hujjatni haqiqatda tekshiradi va portfolio uchun jonli havola beradi; unda haqiqiy shaxsiy ma'lumot yo'q, shuning uchun qonuniy savol unga tegmaydi. Qonun 2026-yil martda o'zgargan: mamlakat ichida saqlash endi faqat biometrik, genetik va telekom ma'lumotiga majburiy — bu tadqiqotsiz, xotiradan aytilganda xato bo'lardi (eski qoida hamma shaxsiy ma'lumotni talab qilardi).
- **Muqobil:** Demosiz to'g'ridan-to'g'ri productionga chiqish — bitta server kam, lekin birinchi deploy xatolari buyurtmachining haqiqiy serverida chiqadi. Yevropa VPS — arzonroq va kuchliroq, lekin yurist tasdig'i va Toshkentdan sekinroq.
- **Tekshiruv savoli:** Nega demo serverdagi ma'lumotni keyin production serverga ko'chirmaymiz, toza o'rnatamiz?
- **Holat:** needs review

## 2026-12-24 — Rozilik (consent) kodi: kod emas, baza kafolat beradi
- **Faza / stage:** 4 (1.1.0)
- **Qaror / vaziyat:** Kassadagi xarid mijozga faqat u telefonida ko'rsatgan bir martalik kod bilan bog'lanadi. Kod savdo bilan bitta tranzaksiyada ishlatiladi, trigger esa "shu tranzaksiyada kod ishlatilganmi" deb tekshiradi.
- **Nega:** Kassir telefon raqamini yozsa, istalgan odamni bog'lay olardi. Kod mijozning roziligi. Tekshiruv bazada bo'lgani uchun ilovada xato bo'lsa ham begona odam bog'lanmaydi. Savdo bekor bo'lsa, tranzaksiya kodni ham "ishlatilmagan" holatiga qaytaradi.
- **Muqobil:** SMS kod — har savdoda pul va vaqt. Faqat ilovada tekshirish — bitta xato yoki yangi yo'l butun himoyani chetlab o'tadi.
- **Tekshiruv savoli:** Nega kod va savdo bitta tranzaksiyada bo'lishi muhim?
- **Holat:** needs review

## 2026-12-24 — "Ko'pi bilan bir marta" va "kamida bir marta" yuborish
- **Faza / stage:** 4 (1.4.0)
- **Qaror / vaziyat:** Reklama xabari yuborishdan **oldin** "sending" deb belgilanadi va xato bo'lsa qayta yuborilmaydi. Fiskal chek esa xato bo'lsa qayta-qayta yuboriladi.
- **Nega:** Tarmoq uzilsa, xabar ketgan-ketmagani noma'lum qoladi. Reklamada ikki marta yuborish yo'qotishdan yomonroq (mijoz bezovta, pul ikki marta). Chekda aksincha: yo'qolgan chek qonunbuzarlik, takrorini esa provayder ID bo'yicha tan oladi.
- **Muqobil:** Hammasini qayta urinish — kodi bitta, lekin reklama takrorlanadi.
- **Tekshiruv savoli:** Buyurtma tayyor bo'lgani haqidagi xabar qaysi turga kirishi kerak va nega?
- **Holat:** needs review

## 2026-12-27 — Reload va restart farqi; umumiy serverda ehtiyotkorlik
- **Faza / stage:** 5 (Ship)
- **Qaror / vaziyat:** Portal serverda faqat `127.0.0.1:8088` da ishga tushirildi, tashqi Caddy ga tegilmadi. Host qo'shish alohida, ruxsat bilan qilinadigan qadam bo'ldi.
- **Nega:** Reload yangi sozlamani uzilishsiz oladi, restart esa dasturni o'chirib yoqadi: shu serverdagi hamma sayt bir necha soniya javob bermaydi. Bu Caddy da `admin off`, ya'ni reload ishlamaydi. Restart fayldagi hali yoqilmagan eski o'zgarishlarni ham kuchga kiritadi.
- **Muqobil:** `admin` ni yoqish — keyin reload ishlaydi, lekin uni yoqish uchun ham bir marta restart kerak va bu boshqa loyihalar sozlamasi.
- **Tekshiruv savoli:** `127.0.0.1:8088` va `0.0.0.0:8088` farqi nima va nega bizga birinchisi kerak?
- **Holat:** needs review

## 2026-12-27 — Deploy skripti: tartib nega muhim
- **Faza / stage:** 5 (Ship)
- **Qaror / vaziyat:** `deploy.sh` avval image yig'adi, keyin zaxira oladi, keyin migratsiya qiladi va faqat oxirida yangi versiyaga o'tadi. `/health` to'g'ri javob bermasa, o'zi eski versiyaga qaytadi.
- **Nega:** Uzoq va xavfli ishlar eski sayt ishlab turganda bajariladi, uzilish bir necha soniya. Zaxira migratsiyadan oldin, chunki keyin olingan zaxirada buzilgan holat ham bo'lardi.
- **Muqobil:** GitHub Actions dan avtomatik joylash — qulay, lekin boshqa loyihalar turgan serverning root kaliti GitHub da turishi kerak bo'lardi.
- **Tekshiruv savoli:** Nega eski ilova yangi (migratsiyadan keyingi) baza bilan ham ishlay oladi?
- **Holat:** needs review

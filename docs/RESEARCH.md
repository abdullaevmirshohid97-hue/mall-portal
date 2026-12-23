# Research

> Faza 2. Har bir fakt manba havolasi va tekshirilgan sana bilan. Faktlar va fikrlar alohida.

- **Sana:** 2026-12-14 (1-qism: onlayn to'lov va fiskal chek); 2026-12-21 (R2: Payme, Click, ATMOS protokollari, 2.4). Xarita muharriri, stack va o'xshash loyihalar keyingi qismda.

## 1. O'xshash loyihalar
| Loyiha | Havola | Nimasi yaxshi | Nimasi yomon |
|---|---|---|---|
| The Dubai Mall | https://thedubaimall.com | Premium vizual uslub, do'konlar katalogi, xizmatlar, xarita | Juda katta hajm, pilot uchun ortiqcha |

> To'liq taqqoslash keyingi qismda.

## 2. Qiyin qismlar va ularni hal qilish usullari

### 2.1 Onlayn to'lov: har do'kon sotuvchi (OPEN_QUESTIONS #16, #24, #25)

**Vaziyat (dasturchi, 2026-12-14):** har do'kon onlayn to'lovga va kassaga **o'z kalitlari** bilan
ulanadi. Shuning uchun ikki model taqqoslandi.

| Model | Qanday ishlaydi | Pul kimdan o'tadi | Fiskal chek kim chiqaradi | Bizning holatga mosligi |
|---|---|---|---|---|
| A. Har do'kon o'z merchant hisobi | Har do'kon Payme Business / Click / boshqa tizimda o'zi shartnoma tuzadi; platforma to'lovni o'sha do'konning kalitlari bilan yaratadi | To'g'ridan-to'g'ri do'konga | Do'konning o'z virtual kassasi (merchant kabinetida sozlanadi) | **Mos** — mijoz aynan shuni aytdi |
| B. Bitta agregator + split | Platforma (markaz) bitta hisob ochadi, agregator pulni do'konlarga bo'lib o'tkazadi | Platforma hisobi orqali | Odatda platforma yoki agregator | Mos emas: markaz pulni ushlab turuvchi bo'lib qoladi, huquqiy yuk ortadi |

**Faktlar (tekshirildi 2026-12-14):**
- Payme Business ochiq hujjatlarda Merchant API (JSON-RPC: `CheckPerformTransaction`, `CreateTransaction`, `PerformTransaction`, `CancelTransaction`, `CheckTransaction`) va Subscribe API ni beradi; split / ko'p sotuvchiga bo'lish hujjatlarda topilmadi. [ubranch/uzbekistan-payment-skills](https://github.com/ubranch/uzbekistan-payment-skills)
- Click hujjatlari bo'yicha jamoa yig'masida "Split Shop" protokoli (to'lovni kontragentlar o'rtasida taqsimlash) bor; rasmiy hujjat (docs.click.uz) to'g'ridan-to'g'ri o'qilmadi. [ubranch/uzbekistan-payment-skills](https://github.com/ubranch/uzbekistan-payment-skills)
- ATMOS dasturchilar sahifasida "Splitting payments" funksiyasi ko'rsatilgan. [atmos.uz/en/for-developers](https://atmos.uz/en/for-developers)
- Multicard, Octo: ochiq hujjatlarda split haqida ma'lumot topilmadi; Multicard hujjati "to'g'ridan-to'g'ri bog'laning". [ansoragroup/uzfintech-skills PR #8](https://github.com/ansoragroup/uzfintech-skills/pull/8)
- Integratorlar ko'p sotuvchili to'lovni provayderning o'zi bilan aniqlashtirishni va har tizimga to'g'ridan-to'g'ri Merchant API ni rejalashtirishni maslahat beradi. [innovialabs.uz](https://innovialabs.uz/en/blog/marketplace-split-payments) · [onedev.uz](https://onedev.uz/en/blog/how-to-accept-online-payments-in-uzbekistan-click-payme-uzum-and-cards)

### 2.2 Fiskal chek va "avtomatik kassa" (#31)

**Faktlar (tekshirildi 2026-12-14; ikkilamchi manbalar — rasmiy matn Soliq qo'mitasidan tekshirilishi kerak):**
- Elektron tijorat yoki elektron to'lov tizimi orqali to'lovda xaridorga elektron fiskal chek berilishi shart; buzilsa Soliq kodeksi 221-modda bo'yicha jarima (Soliq qo'mitasi, 2026-01-03). [one.uz](https://one.uz/en/news/uzbekistan/29126-tax-committee-online-cash-register-usage-is-mandatory.html)
- Payme Business, Click, Uzum merchant kabinetlarida fiskal parametrlar kiritiladi: virtual kassa ID, MXIK kod, soliq stavkasi; noto'g'ri yoki nofaol MXIK bo'lsa to'lov xato bilan tugaydi. [webnum.uz](https://webnum.uz/en/blog/business/kak-podklyuchit-payme-i-click-na-sayt-poshagovaya-instruktsiya-dlya-biznesa-v)
- Click orqali sotuvda chek ma'lumoti Click Merchant API ga yuboriladi (`payment/ofd_data/submit_items`). [GitHub PR misoli](https://github.com/Astronaut05/EditToolbelt/pull/80)
- Ba'zi sxemalarda chekni to'lov tashkiloti o'zi chiqaradi; Payme chek ID, fiskal belgi va QR havolasini qaytarishi mumkin. [kampus-crm PR #69](https://github.com/xrahimov/kampus-crm/pull/69) · [onedev.uz](https://onedev.uz/en/blog/how-to-accept-online-payments-in-uzbekistan-click-payme-uzum-and-cards)
- Marketplace orqali sotuvchilar 2022-yil yozidan fiskal chek berishi shart; onlayn do'konlar reyestri OFD.uz platformasida. [worldnewsam.com](https://worldnewsam.com/story/76850)
- Jismoniy kassa o'rniga bulutli (virtual) kassa ishlatish mumkin. [epos.uz](https://epos.uz/en)

### 2.3 Avvalgi tekshiruvdan (sessiya jurnali, 2026-12-14)
- Apple Pay / Google Pay O'zbekistonda 2026-10-27 dan Visa/MC uchun ishga tushgan; Humo/Uzcard qo'shilishi bank bo'yicha bosqichma-bosqich. [gazeta.uz](https://www.gazeta.uz/en/2026/10/27/google-apple-pay-uzbekistan) · [spot.uz](https://www.spot.uz/en/2026/11/17/apple-pay-cards)
- UzQR 2026-07-01 dan majburiy. [kun.uz](https://kun.uz/en/news/2026/06/23/uzbekistan-rolls-out-mandatory-qr-payment-system-charging-merchants-on-each-transaction-a21a28)

### 2.4 R2 to'lov protokollari (2026-12-21)

**Faktlar:**
- Payme Merchant API (JSON-RPC): `CheckPerformTransaction` (amount, account → `allow`, ixtiyoriy `detail` — fiskal chek: `receipt_type` 0, `items[]`: `title`, `price` (tiyin), `count`, `code` (MXIK), `package_code`, `vat_percent`, ixtiyoriy `discount`, `units`), `CreateTransaction` (id 24 belgi, time ms, amount, account; state 1; **12 soat = 43 200 000 ms** dan keyin timeout, state −1, reason 4), `PerformTransaction` (state 2), `CancelTransaction` (reason; state −1 yoki −2; −31007 — bajarilgan buyurtmani bekor qilib bo'lmaydi), `CheckTransaction`. Summa **tiyinda** (1 so'm = 100). Xato kodlari: −31001 summa, −31003 tranzaksiya yo'q, −31007, −31008 amal mumkin emas, −31050…−31099 account xatosi, −32504 ruxsat yo'q, −32400 tizim, −32300 POST emas, −32700 JSON, −32600, −32601. Bekor sabablari: 1, 2, 3, 4 (timeout), 5 (qaytarish), 10. Checkout: `https://checkout.paycom.uz/base64(m=…;ac.order_id=…;a=<tiyin>;l=uz;c=<qaytish>)`. [developer.help.paycom.uz](https://developer.help.paycom.uz/metody-merchant-api/createtransaction) — tekshirildi 2026-12-21.
- Payme hujjati kirish qismida faqat **Uzcard va HUMO** kartalarini qabul qilishni aytadi; Visa/Mastercard tilga olinmagan. [developer.help.paycom.uz](https://developer.help.paycom.uz/) — tekshirildi 2026-12-21.
- Payme hujjatida `Authorization` sarlavhasi formati va test host o'qib bo'lmadi (sahifalar ochilmadi). Keng tarqalgan integratsiyalarda `Basic base64("Paycom:<kalit>")` va `checkout.test.paycom.uz` — **tasdiqlanmagan**, sandboxda tekshiriladi.
- Click: `ofd_data/submit_items` (fiskallashtirish), `ofd_data/submit_qrcode`, `GET ofd_data/{service_id}/{payment_id}` (chek havolasi); Merchant API `Auth` sarlavhasi bilan; ro'yxatdan o'tganda merchant_id, service_id, merchant_user_id, secret_key beriladi. [docs.click.uz](https://docs.click.uz/en/?p=554) (qidiruv natijasi; sahifa JavaScript bilan chiziladi, to'liq o'qib bo'lmadi) — 2026-12-21.
- Click SHOP API (Prepare/Complete, `sign_string = md5(click_trans_id + service_id + secret_key + merchant_trans_id [+ merchant_prepare_id] + amount + action + sign_time)`, xato kodlari 0, −1…−9) — rasmiy sahifa o'qilmadi; ochiq manbali integratsiyalardagi ko'rinishi bo'yicha, **sandboxda tasdiqlanadi**.
- ATMOS: Uzcard, Humo, Visa, Mastercard bitta to'lov oynasida; Visa akkreditatsiyalangan payment facilitator; REST/JSON API, consumer key/secret. [atmos.uz](https://atmos.uz/en/blog/single-payment-window), [docs.atmos.uz](https://docs.atmos.uz/en/index.html) — 2026-12-21.
- Click fiskallashtirish (Stage 11): `POST https://api.click.uz/v2/merchant/payment/ofd_data/submit_items` — `service_id`, `payment_id`, `items[]`; qatorda SPIC (MXIK, ≤ 17 belgi), PackageCode (≤ 20), dona narxi, ixtiyoriy Labels (≤ 300 markirovka kodi); javob `error_code`, `error_note` (qidiruv natijalaridagi parametr jadvali parchalari; sahifa JavaScript bilan chiziladi va to'liq o'qib bo'lmadi). [docs.click.uz](https://docs.click.uz/en/?p=554) — 2026-12-21. Uchinchi tomon kutubxonasi Click/OFD uchun maydonlarni `Name, SPIC, PackageCode, GoodPrice, Price, Amount, VAT, VATPercent, ReceivedCash/ReceivedCard` deb yozadi. [pay-uz](https://github.com/shaxzodbek-uzb/pay-uz) — 2026-12-21. **Tasdiqlanmagan:** aniq birliklar va `payment_id` — sandboxda tekshiriladi (#92).
- ATMOS API (Stage 8 D): token `POST https://apigw.atmos.uz/token` (Basic consumer_key:consumer_secret, `grant_type=client_credentials`); hisob-faktura `/checkout/invoice/create` (`request_id`, `store_id`, `account`, `amount` tiyinda, `success_url`, `items`/`ofd_items`) va `/checkout/invoice/get` (`success`, `final`); qaytarish `/merchant/pay/reverse`; callback IP lari `92.63.207.0/24`. Callback imzosi algoritmi hujjatda topilmadi — shuning uchun to'lov holatini serverimiz o'zi so'raydi. [docs.atmos.uz](https://docs.atmos.uz/en/index.html) — 2026-12-21, sandboxda tasdiqlanadi.
- Octo (Octobank): Visa/Mastercard internet ekvayring, xalqaro kartalar 3.5%, mahalliy Visa/MC 1.5%; Octobank da hisob shart. [octobank.uz](https://octobank.uz/en/for-business/e-commerce) — 2026-12-21.

**Fikr (tavsiya):** Uzcard/Humo — Payme va Click; Visa/Mastercard — ATMOS adapteri (bank hisobi talab qilmaydi, bitta oynada hammasi). Adapter interfeysi bitta, shuning uchun do'kon Octo yoki boshqasini tanlasa, faqat yangi adapter yoziladi. Haqiqiy kalitlar va sandbox bo'lmaguncha protokollar soxta provayder (test) bilan tekshiriladi.

## 3. Stack va vositalar
| Variant | Afzalligi | Kamchiligi | Narx / bepul limit | Manba |
|---|---|---|---|---|

> Stack qarorlari decisions.md da (2026-12-13); kutubxonalar taqqoslashi keyingi qismda.

## 4. AI modellar / API lar (kerak bo'lsa)
| Model / API | Nima uchun | Narx | Cheklov | Manba |
|---|---|---|---|---|

> MVP da AI model ishlatilmaydi.

## 5. Tavsiya (fikr)
**To'lov:** A-model — har do'kon o'z merchant hisobi. Platforma har do'kon uchun "to'lov ulanishlari"ni
saqlaydi (provayder, merchant ID, kalit — shifrlangan), to'lovni shu do'kon hisobiga yaratadi va
webhookni do'kon kaliti bilan tekshiradi. Pul platformadan o'tmaydi, shuning uchun split kerak emas va
markaz "pul ushlovchi" bo'lmaydi. R2 da birinchi navbatda **Payme va Click** (Uzcard va Humo kartalari
ular orqali ishlaydi, ochiq API va ko'p misol bor); Visa/MC, Apple/Google Pay va UzQR — do'konning banki
yoki provayderi qo'llasa, keyingi integratsiya sifatida. Har provayder bitta "adapter" interfeysi orqali
ulanadi, keyin yangisini qo'shish oson.

**Fiskal chek:** har to'langan buyurtma uchun chek do'konning o'z virtual kassasi orqali avtomatik
chiqadi (provayder kabinetida sozlangan kassa ID, tovar MXIK kodi). Shuning uchun katalogda har tovarga
**MXIK kod** maydoni majburiy bo'ladi (R1 katalogida maydon sifatida qo'shiladi). "Kassa smenasini
avtomatik ochish" kerakmi — #31 javobidan keyin.

**Tekshirish kerak (qo'lda):** Payme va Click bilan bitta platformadan ko'p merchant ulash shartlari;
fiskal chekni kim chiqaradi (provayder yoki do'kon kassasi); Soliq qo'mitasining rasmiy matni.

## 6. Desktop, offline va kiosk (2026-12-14)
**Savollar (qidiruv so'zlari):** "Tauri vs Electron bundle size memory 2026", "Windows 11 kiosk mode single app Edge Assigned Access", "Telegram bot file_id resend photo", "PWA offline storage quota persistent".

**Faktlar:**
- Tauri OS webview dan foydalanadi (Windows da WebView2), Electron esa har ilovaga Chromium qo'shadi. Bitta o'lchovda: diskda 8.6 MiB vs 244 MiB, RAM ~172 MB vs ~409 MB; boshqa maqolalarda o'rnatuvchi 3–10 MB vs 80–200 MB. Raqamlar ilovaga qarab farq qiladi (dev.to/gethopp, tech-insider).
- Windows kiosk: Assigned Access (bitta ilova rejimi) Windows 11 Pro/Enterprise/Education da; Microsoft tavsiyasi — Edge kiosk rejimi. Assigned Access ostida o'rnatilgan PWA qora ekran bilan ochilishi haqida foydalanuvchi xabarlari bor (Microsoft Q&A) — sinab ko'rish kerak.
- Telegram: rasm bir marta yuklangandan keyin javobdagi `file_id` bilan qayta yuborish mumkin, fayl qayta yuklanmaydi; `file_id` faqat shu botga tegishli, `file_unique_id` bilan yuborib bo'lmaydi (core.telegram.org/bots/api, python-telegram-bot wiki).
- Brauzer xotirasi: Cache Storage va IndexedDB bitta kvotani bo'lishadi; xotira odatda "best-effort" — joy tugasa brauzer o'chirishi mumkin, `navigator.storage.persist()` berilsa o'chirilmaydi; `navigator.storage.estimate()` bilan o'lchanadi (web.dev). Kvota hajmi (Chrome da disk foizi) brauzerga qarab farq qiladi — tekshirish kerak.

**Taqqoslash:**

| | Tauri 2 | Electron | Faqat PWA |
|---|---|---|---|
| O'rnatuvchi hajmi | bir necha MB | 80–250 MB | o'rnatuvchi yo'q |
| Lokal disk (katta rasm, video) | kafolatlangan, fayl tizimi | kafolatlangan | best-effort, kvota bilan |
| Kiosk qulfi, printer, skaner | ha (Rust plaginlar) | ha (Node) | brauzerga bog'liq |
| Bitta UI kodi | ha | ha | ha |
| Yangi narsa o'rganish | Rust (oz) | Node (tanish) | yo'q |

**Tavsiya (fikr):** kassa monobloki va kiosk uchun Tauri 2 qobig'i; veb-sayt o'zi PWA keshini oladi (internet qisqa uzilsa ham ochiladi). Bot rasmlari uchun `file_id` keshi (Stage 6). Qaror dasturchida (#59).

### 6a. Faza 5: hosting joyi va narxi (2026-12-22)

**Faktlar (manba bilan):**
- O'zbekistonning "Shaxsiy ma'lumotlar to'g'risida"gi qonuniga 2026-yil mart o'zgarishi (O'RQ-1125, 26.03.2026): majburiy mamlakat ichida saqlash endi faqat biometrik, genetik va O'zbekistondagi telekom operatorlari foydalanuvchilari ma'lumotiga tegishli; qolgan shaxsiy ma'lumot chet elda saqlanishi mumkin — himoya darajasi yetarli deb tan olingan davlatda yoki davlat ro'yxatidagi xalqaro standartlarga muvofiq ([kun.uz](https://kun.uz/en/news/2026/03/27/uzbekistan-amends-personal-data-law-to-facilitate-global-payment-systems), [Bondstone](https://bondstonelaw.com/data-localisation-in-uzbekistan/), [The Diplomat](https://thediplomat.com/2026/10/from-data-localization-to-digital-openness-uzbekistans-regulatory-shift/)). Bir manba 2026-yil iyulda 49 davlat ro'yxati e'lon qilinganini yozadi ([Settle Advisory](https://settleadvisory.com/news-en/localization-of-personal-data-in-uzbekistan-transition-to-a-more-flexible-regulatory-model/)) — faqat bitta manba, yurist tasdiqlashi kerak.
- Bizning ma'lumot: xaridor ismi va telefoni, xaridlar, xodim e-pochtasi — biometrik yoki genetik emas. Ya'ni yangi qoida bo'yicha chet el serveri **mumkin bo'lishi** ehtimoli yuqori; yakuniy javob — buyurtmachining yuristlari (#36).
- Toshkentdagi VPS narxlari (2 vCPU, 4 GB; sahifalar sanasi har xil, ba'zilari 1–2 yil eski — sotib olishdan oldin saytda qayta tekshiring): UzCloud Basic 258 000 so'm/oy, QQS bilan, 20 GB SSD ([uzcloud.uz](https://uzcloud.uz/en/solutions/vps-vds)); MyCloud ~300 000 so'm/oy (kunlik hisob, 60 GB) ([mycloud.uz](https://mycloud.uz/en/vps-servers)); Airnet ~200 000 so'm/oy, Servercore ~293 000 so'm/oy, 50 GB (benchmark sharhi, [hostbor.com](https://hostbor.com/best-vps-in-uzbekistan/)); HostFirst Toshkent $28/oy, 80 GB ([hostfirst.com](https://www.hostfirst.com/uzbekistan-cloud-server-country)).
- Xorij (Yevropa): Hetzner 2026-yil aprel va iyunda narxlarni oshirgan, arzon CX rejalari ba'zan "hozircha mavjud emas" ([Tom's Hardware](https://www.tomshardware.com/tech-industry/hetzner-to-raise-prices-by-up-to-37-percent-from-april-1), [bitdoze](https://www.bitdoze.com/hetzner-cloud-cost-optimized-plans/)); uchinchi tomon saytlarida 4 vCPU / 8 GB ~$8–11/oy, raqamlar bir-biriga mos emas — rasmiy sahifada tekshirish kerak.

**Taqqoslash:**

| | Toshkent VPS | Yevropa VPS (Hetzner va h.k.) |
|---|---|---|
| Narx (2 vCPU / 4 GB) | ~200–300 ming so'm/oy ($16–24) | ~$8–15/oy, ko'proq resurs |
| Toshkentdan tezlik (ping) | eng yaxshi (mamlakat ichida) | ~60–100 ms (taxmin, o'lchanmagan) |
| Qonun (#36) | muammo yo'q | 2026 o'zgarishidan keyin ehtimol mumkin, yurist tasdig'i kerak |
| Payme / Click webhooklari | mahalliy tarmoq | ishlaydi, lekin provayder IP ro'yxati bo'lsa tekshirish kerak |
| Hujjat va barqarorlik | provayderga qarab har xil; benchmark kam | yaxshi hujjatlangan, katta jamoa |

**Tavsiya (fikr):** production uchun Toshkentdagi VPS — qonuniy savol yopiladi, xaridorlarga tez, to'lov provayderlari bilan bir tarmoq; narx farqi oyiga ~$10. Demo (5B) uchun ham **o'sha provayderdan** eng kichik VPS: demo bir vaqtda productionning mashqi bo'ladi (provayder paneli, tarmoq, disk tezligi oldindan ma'lum). Aniq provayderni sotib olishdan oldin 1 kunlik sinov (kunlik hisobli provayderda): `docker build` vaqti, disk tezligi, Toshkentdan ping. Qaror — dasturchi va buyurtmachida (#88, #95).

**Natija (2026-12-23):** dasturchi allaqachon olingan Hostinger VPS ni tanladi (decisions.md). Yuqoridagi tavsiya buyurtmachining production serveri (#88) uchun taklif bo'lib qoladi.

## Manbalar
- [Tauri vs Electron: performance, bundle size (dev.to/gethopp)](https://dev.to/gethopp/tauri-vs-electron-performance-bundle-size-and-the-real-trade-offs-1el4) — tekshirildi 2026-12-14
- [Tauri vs Electron 2026 (tech-insider.org)](https://tech-insider.org/tauri-vs-electron-2026/) — tekshirildi 2026-12-14
- [Windows kiosk configuration (Microsoft Learn)](https://learn.microsoft.com/windows/configuration/kiosk/) — tekshirildi 2026-12-14
- [Telegram Bot API — sendPhoto, file_id](https://core.telegram.org/bots/api#sendphoto) — tekshirildi 2026-12-14
- [python-telegram-bot wiki — Working with files and media](https://github.com/python-telegram-bot/python-telegram-bot/wiki/Working-with-Files-and-Media) — tekshirildi 2026-12-14
- [web.dev — Offline data (PWA)](https://web.dev/learn/pwa/offline-data) — tekshirildi 2026-12-14
- [web.dev — Storage for the web](https://web.dev/articles/storage-for-the-web) — tekshirildi 2026-12-14
- [ubranch/uzbekistan-payment-skills](https://github.com/ubranch/uzbekistan-payment-skills) — tekshirildi 2026-12-14
- [ATMOS for developers](https://atmos.uz/en/for-developers) — tekshirildi 2026-12-14
- [ansoragroup/uzfintech-skills PR #8](https://github.com/ansoragroup/uzfintech-skills/pull/8) — tekshirildi 2026-12-14
- [innovialabs.uz — marketplace split payments](https://innovialabs.uz/en/blog/marketplace-split-payments) — tekshirildi 2026-12-14
- [onedev.uz — online payments in Uzbekistan](https://onedev.uz/en/blog/how-to-accept-online-payments-in-uzbekistan-click-payme-uzum-and-cards) — tekshirildi 2026-12-14
- [one.uz — Tax Committee notice](https://one.uz/en/news/uzbekistan/29126-tax-committee-online-cash-register-usage-is-mandatory.html) — tekshirildi 2026-12-14
- [webnum.uz — Payme/Click ulash](https://webnum.uz/en/blog/business/kak-podklyuchit-payme-i-click-na-sayt-poshagovaya-instruktsiya-dlya-biznesa-v) — tekshirildi 2026-12-14
- [Astronaut05/EditToolbelt PR #80](https://github.com/Astronaut05/EditToolbelt/pull/80) — tekshirildi 2026-12-14
- [xrahimov/kampus-crm PR #69](https://github.com/xrahimov/kampus-crm/pull/69) — tekshirildi 2026-12-14
- [worldnewsam.com — online stores registry](https://worldnewsam.com/story/76850) — tekshirildi 2026-12-14
- [epos.uz](https://epos.uz/en) — tekshirildi 2026-12-14
- [gazeta.uz](https://www.gazeta.uz/en/2026/10/27/google-apple-pay-uzbekistan), [spot.uz](https://www.spot.uz/en/2026/11/17/apple-pay-cards), [kun.uz](https://kun.uz/en/news/2026/06/23/uzbekistan-rolls-out-mandatory-qr-payment-system-charging-merchants-on-each-transaction-a21a28) — tekshirildi 2026-12-14
- [kun.uz — personal data law amendments (2026-03-27)](https://kun.uz/en/news/2026/03/27/uzbekistan-amends-personal-data-law-to-facilitate-global-payment-systems) — tekshirildi 2026-12-22
- [Bondstone — Data localisation in Uzbekistan](https://bondstonelaw.com/data-localisation-in-uzbekistan/) — tekshirildi 2026-12-22
- [The Diplomat — Uzbekistan's regulatory shift (2026-10)](https://thediplomat.com/2026/10/from-data-localization-to-digital-openness-uzbekistans-regulatory-shift/) — tekshirildi 2026-12-22
- [Settle Advisory — localization of personal data](https://settleadvisory.com/news-en/localization-of-personal-data-in-uzbekistan-transition-to-a-more-flexible-regulatory-model/) — tekshirildi 2026-12-22
- [UzCloud VPS/VDS](https://uzcloud.uz/en/solutions/vps-vds) — tekshirildi 2026-12-22
- [MyCloud VPS](https://mycloud.uz/en/vps-servers) — tekshirildi 2026-12-22
- [Hostbor — Airnet vs Servercore benchmarks](https://hostbor.com/best-vps-in-uzbekistan/) — tekshirildi 2026-12-22
- [HostFirst — Uzbekistan cloud server](https://www.hostfirst.com/uzbekistan-cloud-server-country) — tekshirildi 2026-12-22
- [Tom's Hardware — Hetzner price increase](https://www.tomshardware.com/tech-industry/hetzner-to-raise-prices-by-up-to-37-percent-from-april-1) — tekshirildi 2026-12-22
- [bitdoze — Hetzner 2026 pricing and CX availability](https://www.bitdoze.com/hetzner-cloud-cost-optimized-plans/) — tekshirildi 2026-12-22

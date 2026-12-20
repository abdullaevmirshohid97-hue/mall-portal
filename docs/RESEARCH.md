# Research

> Faza 2. Har bir fakt manba havolasi va tekshirilgan sana bilan. Faktlar va fikrlar alohida.

- **Sana:** 2026-12-14 (1-qism: onlayn to'lov va fiskal chek). Xarita muharriri, stack va o'xshash loyihalar keyingi qismda.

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

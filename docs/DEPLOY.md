# Deploy

> Faza 5. Boshqa odam shu fayl bo'yicha loyihani noldan ishga tushira olishi kerak.

- **Jonli havola:**
- **Hosting:**
- **Kerakli environment o'zgaruvchilar:** (`.env.example` ga qarang, haqiqiy qiymatlarni yozmang)

## Qadamlar
1.

## Reverse proxy talablari (yozilib boriladi; server hali yo'q — dasturchi 2026-12-16)

- **`X-Forwarded-Host` ni proxy o'zi yozsin:** `proxy_set_header X-Forwarded-Host $host;` (nginx). Ilova hududni (sayt / admin / kabinet) shu sarlavhadan aniqlaydi (`src/lib/routing.ts` `requestHost`), chunki Next server action redirect'ini ichki so'rov bilan chizadi va unda `Host` = Node serverning o'zi bo'ladi. Proxy bu sarlavhani ustidan yozmasa, mijoz uni o'zi tanlay oladi.
- **Tekshiruv (har deploydan keyin):** `curl -s -H 'X-Forwarded-Host: admin.<domen>' https://<domen>/uz | grep -c 'Do'"'"'konlar'` sayt sahifasini qaytarishi kerak (admin emas). Admin chiqsa — proxy sarlavhani ustidan yozmayapti, deployni to'xtating.
- **`X-Real-IP`:** rate limit va sessiya IP si shundan o'qiladi (`proxy_set_header X-Real-IP $remote_addr;`).
- **`SCREEN_ORIGIN`:** ekran va kiosklar manzili (`https://ekran.<domen>`); bo'sh bo'lsa `ADMIN_ORIGIN` dagi `admin.` o'rniga `ekran.` qo'yiladi. `ekran.<domen>` ham boshqa hostlar kabi shu ilovaga proxy qilinadi va `X-Forwarded-Host` ni proxy o'zi yozadi: ilova faqat ma'lum hostlarni (sayt, admin, kabinet, ekran) qabul qiladi, aks holda juftlashdan keyingi redirect sayt sahifasini chizadi. Ekran cookie si `__Host-` prefiksli, shuning uchun ekran hosti faqat HTTPS da ishlaydi.
- **Tekshiruv (ekran):** `curl -s -o /dev/null -w '%{http_code}' https://ekran.<domen>/api/screen/state` → `401` (cookie siz). `200` chiqsa — nimadir noto'g'ri, deployni to'xtating.
- **Ekran reklamalari (Stage 5 B):** proxy `POST /api/admin/ads` uchun tana chegarasini 100 MB ga qo'ysin (nginx: `location /api/admin/ads { client_max_body_size 100m; }`), qolgan joylarda kichik qoldirilsin. `/media/a/*` fayllarini proxy o'zi bersa, `Range` so'rovlarini qo'llab-quvvatlasin (nginx statik fayllarda buni o'zi qiladi). `/screen-sw.js` uzoq keshlanmasin: `Cache-Control: no-cache` (aks holda ekranlar Service Worker yangilanishini kech oladi).
- **Ekran statistikasi va tungi soatlar (Stage 5 D):** `SCREEN_SLEEP_HOURS` (masalan `23:00-08:00`, yoki `off`) — shu soatlarda barcha ekranlar qora; o'zgarsa ilovani qayta ishga tushiring, ekranlar keyingi pleylist so'rovida (≤ 60 s) oladi. Qurilmalar `POST /api/screen/stats` ga minutiga bir marta yozadi (tana ≤ 96 KB, proxyning odatiy chegarasi yetadi). Kiosk QR havolasi `/<til>/k/<ekran>/<do'kon>` sayt domenida ochiladi (`SITE_ORIGIN` to'g'ri bo'lsin). Tekshiruv: kioskda marshrut oching, QR ni telefon bilan skanerlang — admin "Ekranlar → Statistika" da "QR skanerlandi" 1 ga oshadi.
- **Kiosk qurilmalari (Stage 5 B3):** har kiosk Ubuntu 24.04 LTS Server + `infra/kiosk/install.sh --url https://ekran.<domen>/uz` (to'liq yo'riqnoma va qurilmadagi tekshiruv ro'yxati: `infra/kiosk/README.md`). Serverdan talab: `ekran.<domen>` faqat HTTPS (qurilma cookie si `__Host-`, Secure). Proxy `X-Real-IP` ni o'zi **qayta yozsin** (`proxy_set_header X-Real-IP $remote_addr;`), mijoz yuborganini o'tkazmasin — barcha limitlar (`clientIp()`) shu sarlavhaga tayanadi; boshqa sarlavha ishlatilsa `AUTH_IP_HEADER` ga yozing. Kiosk orqaga qaytarish: ilova versiyasi serverda qaytariladi (kiosklar ≤ 60 s da oladi); qurilmadagi qobiq o'zgarsa, eski `infra/kiosk` bilan `install.sh` qayta ishga tushiriladi. Ekranni admin panelda o'chirish endi uning qurilmalarini ham uzadi: qayta yoqilgandan keyin yangi kod bilan ulanadi.
- **Tekshiruv (ekran, offline):** reliz oldidan bitta sinov ekranida pleylist aylanayotganda serverni (yoki ekran tarmog'ini) o'chiring: reklama aylanishda davom etishi, sahifani qayta yuklaganda ham ochilishi kerak.
- **`SITE_ORIGIN`:** QR stikerlarga bosiladigan sayt manzili (`https://<domen>`); bo'sh bo'lsa `ADMIN_ORIGIN` dan `admin.` olib tashlanadi. Stiker chop etilgandan keyin domen o'zgarsa, eski stikerlar uchun eski domendan yangisiga `/q/*` redirect qoldiring.
- **Telegram bot (Stage 6):** alohida servis `bot/` (Node 20, grammY; `bot/Dockerfile`, foydalanuvchi `node`, `/health`). Sozlamalar `bot/.env.example` da; bazaga hech qanday ulanish yo'q. `BOT_SERVICE_TOKEN` ikki joyda bir xil (`web/.env` va `bot/.env`), kamida 32 belgi (`openssl rand -hex 32`). Tarmoq: bot faqat `edge` tarmog'ida, `WEB_INTERNAL_URL=http://web:3000` (ichki manzil).
  - **Proxy:** `/api/internal/` ni internetdan **umuman o'tkazmasin** (nginx: `location /api/internal/ { return 404; }`); bot unga ichki tarmoqdan boradi. Webhook manzili `https://bot.<domen>/telegram/webhook` (yoki asosiy domenda shu yo'l) bot konteyneriga proxy qilinsin.
  - **Webhook o'rnatish (bir marta, va token yoki domen o'zgarsa):** `curl -s "https://api.telegram.org/bot$BOT_TOKEN/setWebhook" -d url=https://bot.<domen>/telegram/webhook -d secret_token=$BOT_WEBHOOK_SECRET -d 'allowed_updates=["message","callback_query"]'` → `{"ok":true}`. Tekshiruv: `getWebhookInfo` da `last_error_message` bo'lmasin.
  - **Tekshiruv (deploydan keyin):** `curl -s -o /dev/null -w '%{http_code}' https://<domen>/api/internal/bot/promotions?tg=1` → `404` (proxy yopgan); bot konteyneri ichidan `wget -qO- http://web:3000/api/internal/bot/promotions?tg=1` → `401` (tokensiz). Botga `/start` yozing — menyu chiqadi.
  - **Orqaga qaytarish:** bot ilovadan alohida: oldingi image tegi bilan qayta ishga tushiriladi (`docker compose up -d bot` eski teg bilan). Ichki API o'zgarsa web va bot bir xil reliz tegidan bo'lsin.
  - `TELEGRAM_BOT_USERNAME` (web) to'ldirilgach saytda "Telegramda ochish", QR "bot" nishoni va kabinetdagi "Telegram bot" ulash tugmasi yoqiladi.
- **Media:** `MEDIA_ROOT/public` ni proxy to'g'ridan-to'g'ri `/media/` sifatida bersin; `originals/` hech qachon tashqariga chiqmasin.

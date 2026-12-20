# Deploy

> Faza 5. Boshqa odam shu fayl bo'yicha loyihani noldan ishga tushira olishi kerak.
> **Holat (2026-12-20):** server hali yo'q — dasturchi qarori: "deploy qilmagunimcha faqat DEPLOY.md ga yozib borasan". Quyidagi hamma narsa lokal sinovdan o'tgan (image build, Caddy, zaxira va tiklash), lekin haqiqiy serverga qo'yilmagan.

- **Jonli havola:** hali yo'q
- **Hosting:** bitta VPS (Linux, Docker). Tavsiya: 2 vCPU, 4 GB RAM, 60 GB SSD, Ubuntu 24.04 LTS. **ASSUMPTION / ochiq savol #88:** server qayerda (O'zbekistondagi data-markaz yoki xorij) — O'zbekiston fuqarolarining shaxsiy ma'lumoti (xodimlar e-pochtasi, keyin mijozlar) mamlakat ichidagi serverda saqlanishi talab qilinishi mumkin; buyurtmachi bilan va yurist bilan tekshiring.
- **Tarkib:** `infra/prod/docker-compose.yml` — `proxy` (Caddy, HTTPS ni o'zi oladi), `web` (Next.js), `bot`, `db` (PostgreSQL 16), `backup` (har kecha shifrlangan zaxira), `tools` (bir martalik: migratsiya, birinchi superadmin).
- **Kerakli environment o'zgaruvchilar:** `infra/prod/.env.example` (stack), `web/.env.example` → serverda `infra/prod/web.env`, `bot/.env.example` → `infra/prod/bot.env`. Haqiqiy qiymatlar faqat serverda; repoga hech qachon.

## Server tayyorlash (bir marta)

1. Ubuntu 24.04 LTS, yangilanishlar: `sudo apt update && sudo apt -y upgrade && sudo apt -y install unattended-upgrades ufw`.
2. Faqat kalit bilan SSH: `PasswordAuthentication no`, `PermitRootLogin no` (`/etc/ssh/sshd_config.d/poytaxt.conf`), alohida `deploy` foydalanuvchisi `docker` guruhida.
3. **Firewall (S27):** `sudo ufw default deny incoming && sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw allow 443/udp && sudo ufw enable`. Diqqat: Docker e'lon qilingan portlarni ufw dan chetlab o'tadi — shuning uchun compose da port faqat `proxy` da bor; `db`, `web`, `bot` hech qanday port e'lon qilmaydi (`data` tarmog'i `internal: true`, internetga chiqmaydi ham). Tekshiruv: boshqa kompyuterdan `nc -zv <server> 5432` → ulanmasligi kerak.
4. Docker Engine + compose plugin (rasmiy apt repo). `docker info` da `Logging Driver: json-file` bo'lsa, `/etc/docker/daemon.json` ga `{"log-opts": {"max-size": "20m", "max-file": "5"}}` — loglar diskni to'ldirmasin.
5. DNS: `<domen>`, `www`, `admin`, `kabinet`, `ekran`, `bot` — hammasi server IP siga (A yozuv). Caddy sertifikatni birinchi so'rovda oladi (80 va 443 ochiq bo'lishi shart).
6. Zaxira kaliti: **o'z kompyuteringizda** `age-keygen -o poytaxt-backup.key` (ochiq kalit `age1...` ekranga chiqadi). Shaxsiy kalitni parol menejeri / seyfda saqlang; serverga faqat ochiq kalit (`BACKUP_AGE_RECIPIENT`). Kalit yo'qolsa, zaxiralarni ochib bo'lmaydi.

## Birinchi ishga tushirish

1. Repo ni serverga oling (`git clone`, `git checkout v<versiya>`).
2. Image lar (repo ildizidan): `docker build -f web/Dockerfile --target run -t poytaxt-web:<versiya> .`, `docker build -f web/Dockerfile --target tools -t poytaxt-web-tools:<versiya> .`, `docker build -t poytaxt-bot:<versiya> bot`, `docker build -t poytaxt-backup:<versiya> infra/prod/backup`.
3. `infra/prod/.env` (`.env.example` dan), `web.env`, `bot.env` ni to'ldiring. `web.env` da baza manzillari ichki host bilan: `DATABASE_URL=postgresql://db_app:<DB_APP_PASSWORD>@db:5432/mall`, `MIGRATION_DATABASE_URL=postgresql://db_migrator:<DB_MIGRATOR_PASSWORD>@db:5432/mall`; originlar `https://<domen>`, `https://admin.<domen>`, `https://kabinet.<domen>`, `https://ekran.<domen>`; `BETTER_AUTH_SECRET` va `BOT_SERVICE_TOKEN` — `openssl rand -hex 32`. `chmod 600 *.env`.
4. Baza va migratsiya: `cd infra/prod && docker compose --env-file .env up -d db && docker compose --env-file .env run --rm tools` (`prisma migrate deploy`; birinchi marta `infra/postgres/init` rollarni yaratadi).
5. Birinchi superadmin: `docker compose --env-file .env run --rm tools npm run staff:create -- --email <email> --name "<ism>" --role superadmin` (parol ekranda bir marta chiqadi; birinchi kirishda 2FA yoqiladi).
6. Hammasi: `docker compose --env-file .env up -d`. Keyin "Deploydan keyingi tekshiruv".

## Har reliz (yangi versiya)

1. CI yashil va `git tag vX.Y.Z` bor bo'lsin (testlar o'tmasa reliz chiqmaydi).
2. Serverda: `git fetch --tags && git checkout vX.Y.Z`, 4 ta image ni yangi teg bilan build qiling (yuqoridagi 2-qadam).
3. **Migratsiyadan oldin zaxira:** `docker compose --env-file .env exec backup backup.sh`.
4. `.env` da `TAG=X.Y.Z`, so'ng `docker compose --env-file .env run --rm tools` (migratsiya), `docker compose --env-file .env up -d`.
5. "Deploydan keyingi tekshiruv" ni bajaring. Biror band o'tmasa — "Orqaga qaytarish".

## Deploydan keyingi tekshiruv

- `curl -s https://<domen>/health` → `{"status":"ok","version":"X.Y.Z","db":"ok"}` (versiya yangi teg bilan bir xil).
- `docker compose ps` — `web`, `bot`, `db` `healthy`.
- Quyidagi "Reverse proxy talablari"dagi har bir **Tekshiruv** bandi (X-Forwarded-Host, ekran 401, `/api/internal` 404, `/api/e` 403, robots/sitemap).
- Brauzerda: sayt bosh sahifasi, bitta do'kon, admin ga kirish (2FA), kabinetga kirish, botga `/start`.

## Orqaga qaytarish (rollback)

- **Ilova (eng ko'p holat):** `.env` da `TAG` ni oldingi versiyaga qaytaring → `docker compose --env-file .env up -d web bot`. Eski image lar serverda turadi (oxirgi 3 tasini o'chirmang). Tekshiruv: `/health` dagi `version` eski raqamni ko'rsatadi.
- **Migratsiyalar faqat oldinga:** bizning migratsiyalar qo'shuvchi (yangi jadval, ustun, funksiya), shuning uchun eski ilova yangi sxema bilan ishlaydi — odatda bazani qaytarish kerak emas.
- **Baza buzilsa (oxirgi chora):** `docker compose stop web bot`; reliz oldidan olingan zaxirani tiklang: shaxsiy kalitni vaqtincha olib keling, `age -d -i key.txt db-<vaqt>.dump.age > restore.dump`, yangi bo'sh bazaga `pg_restore --exit-on-error -d mall restore.dump` (rollar init skript bilan yaratilgan bo'lsin), `TAG` ni eski versiyaga qo'yib `up -d`. Zaxira va undan keyingi o'zgarishlar oralig'i yo'qoladi — buni buyurtmachiga ayting.
- **Kiosk va bot:** kiosklar ilova versiyasini serverdan oladi (≤ 60 s); bot alohida tegi bilan qaytariladi.

## Zaxira va tiklash (S17, S25)

- `backup` konteyneri har kuni `BACKUP_AT` da (Toshkent vaqti) `pg_dump` (custom format) va media fayllarni `age` bilan ochiq kalitga shifrlaydi: `backups` volume da `db-<UTC vaqt>.dump.age`, `media-<vaqt>.tar.age`; `BACKUP_KEEP_DAYS` (14) kundan eskisi o'chadi. Audit jurnali dump ichida — har kecha uning nusxasi ham bor.
- **Serverdan tashqariga nusxa:** server diski bilan birga yo'qolmasin — kuniga bir marta `backups` volume ni boshqa joyga (masalan, `rclone` bilan S3-mos saqlash yoki boshqa server) ko'chiring. Fayllar shifrlangan, shuning uchun tashqi joyga ishonish shart emas.
- **Tiklash mashqi (oyiga bir marta va har katta relizdan oldin):** `docker compose --env-file .env run --rm -v /yo'l/poytaxt-backup.key:/key.txt:ro backup restore-check.sh /key.txt` — eng yangi zaxirani vaqtinchalik bazaga tiklaydi, do'konlar/foydalanuvchilar/audit sonini va audit xesh zanjirini tekshiradi, bazani o'chiradi. `restore-check: ok` chiqmasa — zaxira yaroqsiz, darhol tuzating. Kalitni mashqdan keyin serverdan olib tashlang. (Lokal sinov 2026-12-20: dev baza 720 KB dump, 57 do'kon, 5320 audit yozuvi, zanjir butun.)

## Monitoring

- `GET /health` (ilova va baza) — tashqi tekshiruvchiga (UptimeRobot va h.k.) har 1–5 daqiqada; 2 marta xato bo'lsa xabar.
- `docker compose logs -f web` — xatolar; `backup` logida har kecha `backup: ok`.
- Disk: `df -h` 80% dan oshsa — eski image lar (`docker image prune`) va zaxiralar.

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
- **Analitika (Stage 7 A):** sayt `POST /api/e` ga kichik hodisa yuboradi (tana ≤ 1 KB). Proxy bu yo'lni **sayt domenida** o'tkazsin (admin/kabinet uchun kerak emas). Ilova `Origin` ni `SITE_ORIGIN` bilan solishtiradi: `SITE_ORIGIN` noto'g'ri bo'lsa, barcha hodisalar 403 oladi va hisobot bo'sh qoladi. Limitlar `X-Real-IP` ga tayanadi (yuqoriga qarang). Tekshiruv: `curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Origin: https://boshqa.example' https://<domen>/api/e` → `403`; saytda bir do'konni oching — admin "Analitika" da "Do'kon kartochkasi" 1 ga oshadi.
- **SEO va kanallar (Stage 7 C):** `/robots.txt` va `/sitemap.xml` ilovaning o'zi beradi (proxy ularni statik fayl deb ushlab qolmasin). `SITE_ORIGIN` to'g'ri bo'lishi shart: sitemap, canonical va JSON-LD dagi barcha manzillar shundan. Markaz sahifalari: `MALL_INSTAGRAM_URL`, `MALL_TELEGRAM_CHANNEL_URL`, `MALL_GOOGLE_BUSINESS_URL`, `MALL_YANDEX_MAPS_URL` (faqat https; o'zgarsa ilovani qayta ishga tushirish yetadi). Profillardagi saytga havolani UTM bilan qo'ying, aks holda analitikada "To'g'ridan-to'g'ri" bo'lib ko'rinadi: Instagram — `https://<domen>/uz?utm_source=instagram`, Telegram kanal — `?utm_source=telegram`, Google Business — `?utm_source=google_business`, Yandex — `?utm_source=yandex_maps`. Tekshiruv: `curl -s https://<domen>/robots.txt` da `Sitemap:` bor; `curl -s https://admin.<domen>/robots.txt` → `Disallow: /`; `curl -s -o /dev/null -w '%{http_code}' https://admin.<domen>/sitemap.xml` → `404`. Ishga tushgach sitemap ni Google Search Console va Yandex Webmaster ga yuboring.
- **Media:** R1 da (bitta server) `/media/*` ni ilovaning o'zi beradi (`src/app/media`: qat'iy yo'l tekshiruvi, `Range`, 30 kunlik kesh) — Caddy uni oddiy proxy qiladi. `originals/` hech qachon tashqariga chiqmaydi (ilova faqat WebP nusxalarni beradi). Keyin CDN qo'shilsa, `/media/` ni u keshlaydi.
- **Caddy (Stage 7 D):** yuqoridagi talablar `infra/prod/Caddyfile` da bajarilgan: `X-Real-IP` va `X-Forwarded-Host` ni Caddy o'zi yozadi (mijozniki qabul qilinmaydi), `/api/internal/*` → 404, tana chegaralari (reklama 100 MB, rasm 32 MB, qolgani 2 MB), `/screen-sw.js` keshlanmaydi, `bot.<domen>` da faqat `/telegram/webhook`. Lokal sinov (2026-12-20, `localhost` sertifikati bilan): soxta `X-Forwarded-Host: admin...` sayt javobini qaytardi, `/api/internal/...` 404, `/api/e` ga 3 MB → 413, `/api/admin/ads` ga 3 MB → ilovaning 403 i (chegara o'tkazdi).

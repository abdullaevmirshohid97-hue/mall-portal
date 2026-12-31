# Deploy

> Faza 5. Boshqa odam shu fayl bo'yicha loyihani noldan ishga tushira olishi kerak.
> **Holat (2026-12-27):** 1.4.2 sinov serverida ishlayapti, uni dasturchi `deploy.sh` bilan o'zi joyladi (Hostinger VPS, Germaniya, `/opt/mall-portal`), faqat namunaviy ma'lumot. HTTPS, `smoke.sh` va xaridorning haqiqiy manzili (soxta sarlavha bilan ham) tekshirildi. Kutyapti: bot tokeni, Eskiz, to'lov kalitlari.

- **Jonli havola (sinov):** https://mall.karopka.uz · https://admin.mall.karopka.uz · https://kabinet.mall.karopka.uz · https://ekran.mall.karopka.uz
- **Hosting:** hozir — sinov uchun Hostinger VPS (Germaniya), faqat namunaviy ma'lumot. Sinovdan o'tgach — Toshkentdagi server (#88). Bizning stack ga kerak: ~3,75 vCPU va ~3,3 GB RAM gacha (compose limitlari), 40+ GB disk, Docker Compose 2.24+.
- **Tarkib:** `infra/prod/docker-compose.yml` — `proxy` (Caddy, HTTPS ni o'zi oladi), `web` (Next.js), `bot`, `db` (PostgreSQL 16), `backup` (har kecha shifrlangan zaxira), `tools` (bir martalik: migratsiya, birinchi superadmin).
- **Kerakli environment o'zgaruvchilar:** `infra/prod/.env.example` (stack), `web/.env.example` → serverda `infra/prod/web.env`, `bot/.env.example` → `infra/prod/bot.env`. Haqiqiy qiymatlar faqat serverda; repoga hech qachon.

## Aniq xarita: `/opt/mall-portal` (sinov serveri)

Buyruqlarni **serverda** (`ssh root@<server IP>` dan keyin, `root@...:~#` ko'ringanda) bittadan kiriting. `ssh-ed25519 AAAA...` bilan boshlanadigan qator buyruq emas, kalit: u faqat `/root/.ssh/authorized_keys` fayliga yoziladi.

| # | Papka | Buyruq | Natija |
|---|---|---|---|
| 1 | har qanday | `apt-get install -y docker-compose-v2 docker-buildx` | `docker compose version` 2.24+ ko'rsatadi. Usiz `unknown command: docker compose` chiqadi |
| 2 | `/opt` | `git clone --branch v1.4.1 https://github.com/abdullaevmirshohid97-hue/mall-portal.git /opt/mall-portal` | kod joyida |
| 3 | `/opt/mall-portal` | image larni yig'ish (pastdagi "Birinchi ishga tushirish" 2-qadam; kichik serverda limitli builder bilan) | `docker images` da `poytaxt-*:1.4.1` |
| 4 | `/opt/mall-portal/infra/prod` | `.env`, `web.env`, `tools.env`, `bot.env` ni to'ldirish, `chmod 600 .env *.env` | `docker compose --env-file .env config -q` jim o'tadi |
| 5 | shu papka | `docker compose --env-file .env up -d db`, keyin `... run --rm tools`, keyin `... run --rm demo` | migratsiyalar va namunaviy do'konlar |
| 6 | shu papka | `docker compose --env-file .env up -d web proxy backup` (bot yo'q) | `docker compose --env-file .env ps` da `web`, `db` healthy |
| 7 | shu papka | `bash add-to-host-caddy.sh --check`, keyin `bash add-to-host-caddy.sh` | beshta manzil HTTPS bilan ochiladi. **Caddy bir necha soniyaga qayta ishga tushadi** |

Har kuni kerak bo'ladiganlar (hammasi `cd /opt/mall-portal/infra/prod` dan keyin): holat — `docker compose --env-file .env ps`; loglar — `docker compose --env-file .env logs --tail 50 web`; to'xtatish — `docker compose --env-file .env stop`; qayta yoqish — `docker compose --env-file .env up -d web proxy backup`.

**Kichik server (1 CPU):** Docker serverdagidan ko'p CPU limitini qabul qilmaydi, shuning uchun `COMPOSE_FILE` oxiriga `:docker-compose.small.yml` qo'shiladi. Image yig'ish boshqa loyihalarni sekinlashtirmasin: `docker buildx create --name poytaxt --driver docker-container --driver-opt memory=1700m,memory-swap=2900m,cpu-period=100000,cpu-quota=60000`, so'ng har image uchun `docker buildx --builder poytaxt build --load ...` (birinchi marta ~10 daqiqa), oxirida `docker stop buildx_buildkit_poytaxt0`.

**Caddy da `admin off` bo'lsa** `reload` ishlamaydi, faqat `restart`. Avval `Caddyfile` oxirgi restart dan keyin o'zgarganmi, ko'ring: restart o'sha o'zgarishlarni ham yoqadi (`systemctl show caddy -p ActiveEnterTimestamp` va faylning sanasi).

## Birinchi kun: qaysi sozlama nima uchun

| O'zgaruvchi | Fayl | Majburiymi | Bo'sh qolsa nima bo'ladi |
|---|---|---|---|
| `DOMAIN`, `ACME_EMAIL`, `TAG`, `POSTGRES_PASSWORD`, `DB_MIGRATOR_PASSWORD`, `DB_APP_PASSWORD`, `BACKUP_AGE_RECIPIENT` | `.env` | ha | compose ishga tushmaydi va qaysi biri yo'qligini aytadi |
| `ROBOTS_TAG` | `.env` | sinov serverida ha: `"noindex, nofollow"` | sayt qidiruv tizimlariga ochiq |
| `COMPOSE_FILE`, `PROXY_BIND` | `.env` | umumiy VPS da ha | Caddy 80/443 ni egallashga urinadi |
| `DATABASE_URL`, `BETTER_AUTH_SECRET` | `web.env` | ha | ilova ishlamaydi |
| `ADMIN_ORIGIN`, `CABINET_ORIGIN`, `SITE_ORIGIN`, `SCREEN_ORIGIN` | `web.env` | ha | kirish, QR havolalar va analitika noto'g'ri manzil bilan ishlaydi |
| `MIGRATION_DATABASE_URL` | faqat `tools.env` | ha | migratsiya ishlamaydi |
| `SMS_PROVIDER=eskiz`, `ESKIZ_EMAIL`, `ESKIZ_PASSWORD`, `ESKIZ_FROM` | `web.env` | xaridorlar kirishi uchun | xaridor kira olmaydi, sayt "SMS yuborib bo'lmadi" deydi; qolgani ishlaydi |
| `PAYMENT_MASTER_KEYS`, `PAYMENT_MASTER_KEY_ID` | `web.env` | do'kon kalit kiritishi uchun | do'kon Payme/Click/ATMOS kalitini saqlay olmaydi |
| `PAYME_ALLOWED_IPS`, `CLICK_ALLOWED_IPS` | `web.env` | hozircha yo'q (dasturchi: keyin ko'ramiz) | har manzildan qabul qilinadi, lekin kalit yoki imzo baribir tekshiriladi |
| `BOT_SERVICE_TOKEN`, `TELEGRAM_BOT_USERNAME`; `BOT_TOKEN`, `BOT_WEBHOOK_SECRET` | `web.env`; `bot.env` | bot ochilganda (#80) | `bot` servisini ishga tushirmang (`up -d web proxy backup`); saytda bot tugmalari ko'rinmaydi |
| `MALL_*` | `web.env`, `bot.env` | yo'q | footerda havola, botda manzil ko'rinmaydi |

## Umumiy VPS: serverda boshqa loyihalar ham bor

Bizning stack boshqa loyihalarga tegmaydi: alohida compose loyihasi (`poytaxt`), o'z tarmoqlari, volume lari va CPU/RAM limitlari. Yagona to'qnashuv — 80 va 443 portlar: ularni serverdagi mavjud proxy ushlab turadi.

1. **Avval qarang, hech narsani o'zgartirmang:** `sudo ss -ltnp '( sport = :80 or sport = :443 )'` (portlarni kim ushlagan), `docker ps`, `free -h`, `df -h`, `docker compose version` (2.24+).
2. **DNS:** faqat subdomenlar, hammasi VPS IP siga A yozuv: `mall`, `admin.mall`, `kabinet.mall`, `ekran.mall`, `bot.mall` (`.karopka.uz`). `karopka.uz` ning o'zi va `www` boshqa loyihalar uchun: ularga yozuv qo'ymang va o'zgartirmang. Domen Ahost da ro'yxatdan o'tgan; 2026-12-24 da uning nameserverlari (`dns1.ahost.uz`, `dns2.ahost.uz`) bu domenga javob bermayotgan edi — avval DNS zona ochilishi kerak.
3. `infra/prod/.env`: `DOMAIN=mall.karopka.uz`, `ROBOTS_TAG="noindex, nofollow"`, `COMPOSE_FILE=docker-compose.yml:docker-compose.shared.yml`, `PROXY_BIND=127.0.0.1:8088` — bu mavjud proxy **serverning o'zida** (systemd) ishlasa. **`0.0.0.0` qo'ymang:** port internetga ochilib qoladi va mijoz o'z IP sini soxtalashtira oladi.
   `ip route` da `172.31.88.0/24` band bo'lsa, `.env` da `EDGE_SUBNET` va `EDGE_GATEWAY` ni birga o'zgartiring.
   **Mavjud proxy Docker ichida bo'lsa** (`docker ps` da 80/443 li konteyner ko'rinadi): `COMPOSE_FILE=docker-compose.yml:docker-compose.shared.yml:docker-compose.shared-docker.yml`, `PROXY_BIND` kerak emas. Stack ishga tushgach: `docker network connect --ip 172.31.89.2 poytaxt_front <proxy konteyneri>`, proxyda manzil `http://poytaxt-proxy:80`. Shu tarmoqni proxyning o'z compose fayliga ham yozing (`outer-proxy.example`), aks holda konteyner qayta yaratilganda ulanish yo'qoladi va sayt 502/503 beradi.
   **Sayt `503 Proxy setup: ...` desa** — bu ataylab: tashqi proxy noto'g'ri ulangan. Bo'lmasa barcha xaridorlar bitta manzil bo'lib ko'rinar va bitta SMS limitini bo'lishardi. Matnda nima yetishmasligi yozilgan. Fayllarni o'zgartirsangiz: `infra/prod/test-shared-proxy.sh` (CI ham yuritadi).
   **Tekshiruv (o'rnatgandan keyin, majburiy):** telefonning mobil internetidan `/uz/login` da kod so'rang, so'ng kompyuterdan soxta sarlavha bilan bir so'rov yuboring; `SELECT ip, created_at FROM customer_otps ORDER BY created_at DESC LIMIT 5` da har biri **o'z haqiqiy** IP si bo'lsin (`172.x` yoki soxta manzil emas).
4. Mavjud proxyga beshta host qo'shing: tayyor misol `infra/prod/outer-proxy.example` (Caddy va nginx). HTTPS sertifikatini tashqi proxy oladi. Avval sozlamani tekshiring (`caddy validate` yoki `nginx -t`), keyin **reload** qiling, restart emas — boshqa loyihalar uzilmasin. O'zgartirishdan oldin faylidan nusxa oling.
5. Qolgani pastdagi "Birinchi ishga tushirish" bilan bir xil (server tayyorlashdagi SSH, ufw va Docker qadamlarini boshqa loyihalar egasi bilan kelishmasdan o'zgartirmang).
6. **Namunaviy ma'lumot:** `docker compose --env-file .env run --rm demo` — xarita, do'konlar, rasmli tovarlar, aksiyalar va bir oylik kassa sotuvlari. Ikkinchi marta ishga tushirilsa hech narsa o'zgarmaydi. Keyin admin → Xarita da qoralamani ko'rib, nashr qiling.
7. **Toshkentga ko'chirish:** yangi serverga toza o'rnatiladi (yangi sirlar, demo ma'lumotsiz); DNS yangi domenga qo'yiladi. Sinov serverida `docker compose --env-file .env down -v` stack ni volume lari bilan o'chiradi va tashqi proxydan beshta host olib tashlanadi.

## Server tayyorlash (bir marta)

1. Ubuntu 24.04 LTS, yangilanishlar: `sudo apt update && sudo apt -y upgrade && sudo apt -y install unattended-upgrades ufw`.
2. Faqat kalit bilan SSH: `PasswordAuthentication no`, `PermitRootLogin no` (`/etc/ssh/sshd_config.d/poytaxt.conf`), alohida `deploy` foydalanuvchisi `docker` guruhida.
3. **Firewall (S27):** `sudo ufw default deny incoming && sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw allow 443/udp && sudo ufw enable`. Diqqat: Docker e'lon qilingan portlarni ufw dan chetlab o'tadi — shuning uchun compose da port faqat `proxy` da bor; `db`, `web`, `bot` hech qanday port e'lon qilmaydi (`data` tarmog'i `internal: true`, internetga chiqmaydi ham). Tekshiruv: boshqa kompyuterdan `nc -zv <server> 5432` → ulanmasligi kerak.
4. Docker Engine + compose plugin (rasmiy apt repo). `docker info` da `Logging Driver: json-file` bo'lsa, `/etc/docker/daemon.json` ga `{"log-opts": {"max-size": "20m", "max-file": "5"}}` — loglar diskni to'ldirmasin.
5. DNS: `<domen>`, `www`, `admin`, `kabinet`, `ekran`, `bot` — hammasi server IP siga (A yozuv). Caddy sertifikatni birinchi so'rovda oladi (80 va 443 ochiq bo'lishi shart). **AAAA (IPv6) yozuv qo'ymang**, agar Docker da IPv6 (`"ipv6": true`, `"ip6tables": true` daemon.json da) yoqilmagan bo'lsa: aks holda IPv6 mijozlar docker-proxy orqali bitta ichki manzil bo'lib ko'rinadi va hamma bitta limitni bo'lishadi (review 2026-12-20, M2). Ilova IPv6 manzillarni /64 tarmoq bo'yicha hisoblaydi.
6. Zaxira kaliti: **o'z kompyuteringizda** `age-keygen -o poytaxt-backup.key` (ochiq kalit `age1...` ekranga chiqadi). Shaxsiy kalitni parol menejeri / seyfda saqlang; serverga faqat ochiq kalit (`BACKUP_AGE_RECIPIENT`). Kalit yo'qolsa, zaxiralarni ochib bo'lmaydi.

## Birinchi ishga tushirish

1. Repo ni serverga oling (`git clone`, `git checkout v<versiya>`).
2. Image lar (repo ildizidan): `docker build -f web/Dockerfile --target run -t poytaxt-web:<versiya> .`, `docker build -f web/Dockerfile --target tools -t poytaxt-web-tools:<versiya> .`, `docker build -t poytaxt-bot:<versiya> bot`, `docker build -t poytaxt-backup:<versiya> infra/prod/backup`.
3. `infra/prod/.env` (`.env.example` dan), `web.env`, `tools.env`, `bot.env` ni to'ldiring. `web.env` da baza manzili ichki host bilan: `DATABASE_URL=postgresql://db_app:<DB_APP_PASSWORD>@db:5432/mall`. **`MIGRATION_DATABASE_URL=postgresql://db_migrator:<DB_MIGRATOR_PASSWORD>@db:5432/mall` faqat `tools.env` da** — uni faqat bir martalik `tools` konteyneri oladi; `web.env` ga qo'yilsa web konteyneri ishlamaydi (bazaga har murojaat va `/health` xato beradi, konteyner `unhealthy`) (ataylab: sxema egasining paroli doimiy ishlovchi saytda turmasin; review 2026-12-20, H1). Originlar `https://<domen>`, `https://admin.<domen>`, `https://kabinet.<domen>`, `https://ekran.<domen>`; `BETTER_AUTH_SECRET` va `BOT_SERVICE_TOKEN` — `openssl rand -hex 32`. `chmod 600 .env *.env`.
4. Baza va migratsiya: `cd infra/prod && docker compose --env-file .env up -d db && docker compose --env-file .env run --rm tools` (`prisma migrate deploy`; birinchi marta `infra/postgres/init` rollarni yaratadi).
5. Birinchi superadmin: `docker compose --env-file .env run --rm tools npm run staff:create -- --email <email> --name "<ism>" --role superadmin` (parol ekranda bir marta chiqadi; birinchi kirishda 2FA yoqiladi).
6. Hammasi: `docker compose --env-file .env up -d`. Keyin "Deploydan keyingi tekshiruv".

## Har reliz (yangi versiya)

1. Kompyuterda: CI yashil, `main` ga merge qilingan, `VERSION` fayli ko'tarilgan, **undan keyin** `git tag vX.Y.Z` push qilingan (testlar o'tmasa reliz chiqmaydi).
2. Serverda **bitta buyruq**:
   ```
   ssh root@<server IP>
   cd /opt/mall-portal/infra/prod
   bash deploy.sh X.Y.Z
   ```
3. Kompyuterda: `PROXY=1 bash scripts/smoke.sh https://<domen> X.Y.Z` va "Deploydan keyingi tekshiruv".

`deploy.sh` nima qiladi:

| Qadam | Nima | Xato bo'lsa |
|---|---|---|
| 1 Check | compose bor, sozlama fayllari to'liq, 8 GB bo'sh joy | to'xtaydi, hech narsa o'zgarmagan |
| 2 Code | `vX.Y.Z` tegidagi kodni oladi | teg yo'q, tegdagi `VERSION` boshqa yoki serverda fayl qo'lda o'zgartirilgan bo'lsa to'xtaydi |
| 3 Images | limitli builder bilan yig'adi (~10 daqiqa), eski sayt ishlab turadi | to'xtaydi, eski versiya ishlayapti |
| 4 Backup | bazaning shifrlangan zaxirasi | to'xtaydi |
| 5 Database | migratsiyalar | to'xtaydi, eski versiya ishlayapti |
| 6 Start | yangi versiyaga o'tadi (bir necha soniya uzilish) | eski versiyaga o'zi qaytadi |
| 7 Health | `/health` yangi versiyani ko'rsatishini kutadi | eski versiyaga o'zi qaytadi |
| Clean up | eng yangi 3 versiya qoladi (ishlayotgani va qaytish versiyasi hech qachon o'chmaydi), yig'ish keshi 2 GB dan oshmaydi | sayt ishlayveradi, `bash deploy.sh clean` bilan qayta uriniladi |

Boshqa buyruqlar: `bash deploy.sh status`, `bash deploy.sh rollback`, `bash deploy.sh clean`. Sinovi: `infra/prod/test-deploy.sh` (CI ham yuritadi).

## Deploydan keyingi tekshiruv

- `curl -s https://<domen>/health` → `{"status":"ok","version":"X.Y.Z","db":"ok"}` (versiya yangi teg bilan bir xil).
- `docker compose ps` — `web`, `bot`, `db` `healthy`.
- Quyidagi "Reverse proxy talablari"dagi har bir **Tekshiruv** bandi (X-Forwarded-Host, ekran 401, `/api/internal` 404, `/api/e` 403, robots/sitemap).
- Brauzerda: sayt bosh sahifasi, bitta do'kon, admin ga kirish (2FA), kabinetga kirish, botga `/start`.

## Orqaga qaytarish (rollback)

- **Ilova (eng ko'p holat):** `bash deploy.sh rollback`. Qo'lda: `.env` da `TAG` ni oldingi versiyaga qaytaring → `docker compose --env-file .env up -d web bot`. Eski image lar serverda turadi (oxirgi 3 tasini o'chirmang). Tekshiruv: `/health` dagi `version` eski raqamni ko'rsatadi.
- **Migratsiyalar faqat oldinga:** bizning migratsiyalar qo'shuvchi (yangi jadval, ustun, funksiya), shuning uchun eski ilova yangi sxema bilan ishlaydi — odatda bazani qaytarish kerak emas.
- **Baza buzilsa (oxirgi chora):** `docker compose stop web bot`; reliz oldidan olingan zaxirani tiklang: shaxsiy kalitni vaqtincha olib keling, `age -d -i key.txt db-<vaqt>.dump.age > restore.dump`, yangi bo'sh bazaga `pg_restore --exit-on-error -d mall restore.dump` (rollar init skript bilan yaratilgan bo'lsin), `TAG` ni eski versiyaga qo'yib `up -d`. Zaxira va undan keyingi o'zgarishlar oralig'i yo'qoladi — buni buyurtmachiga ayting.
- **Kiosk va bot:** kiosklar ilova versiyasini serverdan oladi (≤ 60 s); bot alohida tegi bilan qaytariladi.

## Zaxira va tiklash (S17, S25)

- `backup` konteyneri har kuni `BACKUP_AT` da (Toshkent vaqti) `pg_dump` (custom format) va media fayllarni `age` bilan ochiq kalitga shifrlaydi: `backups` volume da `db-<UTC vaqt>.dump.age`, `media-<vaqt>.tar.age`; `BACKUP_KEEP_DAYS` (14) kundan eskisi o'chadi — lekin faqat o'sha kechadagi zaxira muvaffaqiyatli bo'lsa, va eng yangi 7 ta baza zaxirasi doim qoladi. `pg_dump` xato bersa yoki shifrlangan fayl 4 KB dan kichik bo'lsa, skript xato bilan tugaydi va hech narsa o'chirilmaydi (review 2026-12-20, H2; lokal sinov: noto'g'ri parol → exit 1, eski fayllar joyida). Audit jurnali dump ichida — har kecha uning nusxasi ham bor.
- **Serverdan tashqariga nusxa:** server diski bilan birga yo'qolmasin — kuniga bir marta `backups` volume ni boshqa joyga (masalan, `rclone` bilan S3-mos saqlash yoki boshqa server) ko'chiring. Fayllar shifrlangan, shuning uchun tashqi joyga ishonish shart emas.
- **Tiklash mashqi (oyiga bir marta va har katta relizdan oldin):** `docker compose --env-file .env run --rm -v /yo'l/poytaxt-backup.key:/key.txt:ro backup restore-check.sh /key.txt` — eng yangi zaxirani vaqtinchalik bazaga tiklaydi, do'konlar/foydalanuvchilar/audit sonini va audit xesh zanjirini tekshiradi, bazani o'chiradi. `restore-check: ok` chiqmasa — zaxira yaroqsiz, darhol tuzating. Kalitni mashqdan keyin serverdan olib tashlang. (Lokal sinov 2026-12-20: dev baza 720 KB dump, 57 do'kon, 5320 audit yozuvi, zanjir butun.)

## Yuklama himoyasi

**Bor:**
- Caddy: so'rov sarlavhasini 10 soniyadan sekin yuborgan ulanish uziladi; tana chegaralari 2 / 32 / 100 MB.
- Har konteynerda CPU va RAM limiti: hujum bo'lsa ham VPS dagi boshqa loyihalar resurssiz qolmaydi.
- Ilova: kirish, SMS, qidiruv, webhook, eksport va yuklashlarda IP, odam yoki do'kon bo'yicha limit; analitika jadvali kuniga ko'pi bilan 20 000 yangi qator ochadi.
- `/media/*` 30 kun brauzer keshida turadi.

**Yo'q (bilib qo'ying):**
- Caddy ning standart image ida "bir IP dan soniyasiga N so'rov" chegarasi yo'q (alohida modul bilan yig'ish kerak). Kerak bo'lsa, tashqi proxyda qo'ying (nginx `limit_req`, 20 so'rov/s, burst 60) — mall Wi-Fi si bitta IP bo'lgani uchun pastroq qo'ymang.
- CDN yo'q. Trafik oshsa yoki hujum bo'lsa: Cloudflare ni oldiga qo'yish. Unda haqiqiy mijoz IP si boshqa sarlavhada keladi: `trusted_proxies` ni Cloudflare manzillariga moslamasdan yoqmang, aks holda hamma bitta limitni bo'lishadi.

**Hujum paytida:** `docker stats` (kim resurs yeyapti) → `docker compose --env-file .env logs --since 10m proxy web` → manzil aniq bo'lsa Hostinger panelidagi firewall da yoping → bo'lmasa `docker compose --env-file .env stop web` (sayt o'chadi, ma'lumot joyida qoladi).

## Monitoring

- `GET /health` (ilova va baza) — tashqi tekshiruvchiga (UptimeRobot va h.k.) har 1–5 daqiqada; 2 marta xato bo'lsa xabar.
- `docker compose logs -f web` — xatolar; `backup` logida har kecha `backup: ok`.
- Disk: `df -h` 80% dan oshsa — eski image lar (`docker image prune`) va zaxiralar.
- **Analitika jadvalini tozalash (oyiga bir marta):** `docker compose --env-file .env exec db psql -U postgres -d mall -c "SELECT site_stats_prune(400)"` — 400 kundan eski kunlik hisoblar o'chadi (funksiya 90 kundan kamini qabul qilmaydi; faqat egasi chaqira oladi, ilova emas). Yillik taqqoslash uchun 400 kun yetadi.

## Reverse proxy talablari (yozilib boriladi; server hali yo'q — dasturchi 2026-12-16)

- **`X-Forwarded-Host` ni proxy o'zi yozsin:** production da buni Caddy (`infra/prod/Caddyfile`, `header_up X-Forwarded-Host {host}`) qiladi; boshqa proxy uchun (nginx): `proxy_set_header X-Forwarded-Host $host;`. Ilova hududni (sayt / admin / kabinet) shu sarlavhadan aniqlaydi (`src/lib/routing.ts` `requestHost`), chunki Next server action redirect'ini ichki so'rov bilan chizadi va unda `Host` = Node serverning o'zi bo'ladi. Proxy bu sarlavhani ustidan yozmasa, mijoz uni o'zi tanlay oladi.
- **Tekshiruv (har deploydan keyin):** `curl -s -H 'X-Forwarded-Host: admin.<domen>' https://<domen>/uz | grep -c 'Do'"'"'konlar'` sayt sahifasini qaytarishi kerak (admin emas). Admin chiqsa — proxy sarlavhani ustidan yozmayapti, deployni to'xtating.
- **`X-Real-IP`:** rate limit va sessiya IP si shundan o'qiladi; Caddy (`infra/prod/Caddyfile`, `header_up X-Real-IP {remote_host}`) uni o'zi yozadi (boshqa proxy uchun nginx: `proxy_set_header X-Real-IP $remote_addr;`). **Tekshiruv (deploydan keyin):** telefon (mobil internet) dan admin ga kiring, so'ng `docker compose --env-file .env exec db psql -U postgres -d mall -c "SELECT ip_address FROM sessions ORDER BY created_at DESC LIMIT 1"` — sizning haqiqiy manzilingiz bo'lsin, `172.x` (docker ichki manzili) emas. Ichki manzil chiqsa — hamma bitta limitni bo'lishadi, deployni to'xtating.
- **`SCREEN_ORIGIN`:** ekran va kiosklar manzili (`https://ekran.<domen>`); bo'sh bo'lsa `ADMIN_ORIGIN` dagi `admin.` o'rniga `ekran.` qo'yiladi. `ekran.<domen>` ham boshqa hostlar kabi shu ilovaga proxy qilinadi va `X-Forwarded-Host` ni proxy o'zi yozadi: ilova faqat ma'lum hostlarni (sayt, admin, kabinet, ekran) qabul qiladi, aks holda juftlashdan keyingi redirect sayt sahifasini chizadi. Ekran cookie si `__Host-` prefiksli, shuning uchun ekran hosti faqat HTTPS da ishlaydi.
- **Tekshiruv (ekran):** `curl -s -o /dev/null -w '%{http_code}' https://ekran.<domen>/api/screen/state` → `401` (cookie siz). `200` chiqsa — nimadir noto'g'ri, deployni to'xtating.
- **Ekran reklamalari (Stage 5 B):** tana chegaralarini Caddy (`infra/prod/Caddyfile`) qo'yadi: `POST /api/admin/ads` — 100 MB, admin/kabinet yuklashlari — 32 MB, qolgani — 2 MB (boshqa proxy uchun nginx: `location /api/admin/ads { client_max_body_size 100m; }`). `/media/a/*` fayllarini ilova `Range` bilan beradi; proxy ularni o'zi bersa, `Range` ni qo'llab-quvvatlasin. `/screen-sw.js` uzoq keshlanmasin: Caddy `Cache-Control: no-cache` qo'yadi (aks holda ekranlar Service Worker yangilanishini kech oladi).
- **Ekran statistikasi va tungi soatlar (Stage 5 D):** `SCREEN_SLEEP_HOURS` (masalan `23:00-08:00`, yoki `off`) — shu soatlarda barcha ekranlar qora; o'zgarsa ilovani qayta ishga tushiring, ekranlar keyingi pleylist so'rovida (≤ 60 s) oladi. Qurilmalar `POST /api/screen/stats` ga minutiga bir marta yozadi (tana ≤ 96 KB, proxyning odatiy chegarasi yetadi). Kiosk QR havolasi `/<til>/k/<ekran>/<do'kon>` sayt domenida ochiladi (`SITE_ORIGIN` to'g'ri bo'lsin). Tekshiruv: kioskda marshrut oching, QR ni telefon bilan skanerlang — admin "Ekranlar → Statistika" da "QR skanerlandi" 1 ga oshadi.
- **Kiosk qurilmalari (Stage 5 B3):** har kiosk Ubuntu 24.04 LTS Server + `infra/kiosk/install.sh --url https://ekran.<domen>/uz` (to'liq yo'riqnoma va qurilmadagi tekshiruv ro'yxati: `infra/kiosk/README.md`). Serverdan talab: `ekran.<domen>` faqat HTTPS (qurilma cookie si `__Host-`, Secure). Proxy `X-Real-IP` ni o'zi **qayta yozsin** (Caddy `infra/prod/Caddyfile` da shunday; boshqa proxy uchun nginx: `proxy_set_header X-Real-IP $remote_addr;`), mijoz yuborganini o'tkazmasin — barcha limitlar (`clientIp()`) shu sarlavhaga tayanadi; boshqa sarlavha ishlatilsa `AUTH_IP_HEADER` ga yozing. Kiosk orqaga qaytarish: ilova versiyasi serverda qaytariladi (kiosklar ≤ 60 s da oladi); qurilmadagi qobiq o'zgarsa, eski `infra/kiosk` bilan `install.sh` qayta ishga tushiriladi. Ekranni admin panelda o'chirish endi uning qurilmalarini ham uzadi: qayta yoqilgandan keyin yangi kod bilan ulanadi.
- **Tekshiruv (ekran, offline):** reliz oldidan bitta sinov ekranida pleylist aylanayotganda serverni (yoki ekran tarmog'ini) o'chiring: reklama aylanishda davom etishi, sahifani qayta yuklaganda ham ochilishi kerak.
- **`SITE_ORIGIN`:** QR stikerlarga bosiladigan sayt manzili (`https://<domen>`); bo'sh bo'lsa `ADMIN_ORIGIN` dan `admin.` olib tashlanadi. Stiker chop etilgandan keyin domen o'zgarsa, eski stikerlar uchun eski domendan yangisiga `/q/*` redirect qoldiring.
- **Telegram bot (Stage 6):** alohida servis `bot/` (Node 20, grammY; `bot/Dockerfile`, foydalanuvchi `node`, `/health`). Sozlamalar `bot/.env.example` da; bazaga hech qanday ulanish yo'q. `BOT_SERVICE_TOKEN` ikki joyda bir xil (`web/.env` va `bot/.env`), kamida 32 belgi (`openssl rand -hex 32`). Tarmoq: bot faqat `edge` tarmog'ida, `WEB_INTERNAL_URL=http://web:3000` (ichki manzil).
  - **Proxy:** `/api/internal/` internetdan **umuman o'tmaydi** — Caddy (`infra/prod/Caddyfile`) unga 404 qaytaradi (boshqa proxy uchun nginx: `location /api/internal/ { return 404; }`); bot unga ichki tarmoqdan boradi. Webhook manzili `https://bot.<domen>/telegram/webhook` — Caddy faqat shu yo'lni bot konteyneriga o'tkazadi.
  - **Webhook o'rnatish (bir marta, va token yoki domen o'zgarsa):** `curl -s "https://api.telegram.org/bot$BOT_TOKEN/setWebhook" -d url=https://bot.<domen>/telegram/webhook -d secret_token=$BOT_WEBHOOK_SECRET -d 'allowed_updates=["message","callback_query"]'` → `{"ok":true}`. Tekshiruv: `getWebhookInfo` da `last_error_message` bo'lmasin.
  - **Tekshiruv (deploydan keyin):** `curl -s -o /dev/null -w '%{http_code}' https://<domen>/api/internal/bot/promotions?tg=1` → `404` (proxy yopgan); bot konteyneri ichidan `wget -qO- http://web:3000/api/internal/bot/promotions?tg=1` → `401` (tokensiz). Botga `/start` yozing — menyu chiqadi.
  - **Orqaga qaytarish:** bot ilovadan alohida: oldingi image tegi bilan qayta ishga tushiriladi (`docker compose up -d bot` eski teg bilan). Ichki API o'zgarsa web va bot bir xil reliz tegidan bo'lsin.
  - `TELEGRAM_BOT_USERNAME` (web) to'ldirilgach saytda "Telegramda ochish", QR "bot" nishoni va kabinetdagi "Telegram bot" ulash tugmasi yoqiladi.
- **Analitika (Stage 7 A):** sayt `POST /api/e` ga kichik hodisa yuboradi (tana ≤ 1 KB). Proxy bu yo'lni **sayt domenida** o'tkazsin (admin/kabinet uchun kerak emas). Ilova `Origin` ni `SITE_ORIGIN` bilan solishtiradi: `SITE_ORIGIN` noto'g'ri bo'lsa, barcha hodisalar 403 oladi va hisobot bo'sh qoladi. Limitlar `X-Real-IP` ga tayanadi (yuqoriga qarang). Tekshiruv: `curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Origin: https://boshqa.example' https://<domen>/api/e` → `403`; saytda bir do'konni oching — admin "Analitika" da "Do'kon kartochkasi" 1 ga oshadi.
- **SEO va kanallar (Stage 7 C):** `/robots.txt` va `/sitemap.xml` ilovaning o'zi beradi (proxy ularni statik fayl deb ushlab qolmasin). `SITE_ORIGIN` to'g'ri bo'lishi shart: sitemap, canonical va JSON-LD dagi barcha manzillar shundan. Markaz sahifalari: `MALL_INSTAGRAM_URL`, `MALL_TELEGRAM_CHANNEL_URL`, `MALL_GOOGLE_BUSINESS_URL`, `MALL_YANDEX_MAPS_URL` (faqat https; o'zgarsa ilovani qayta ishga tushirish yetadi). Profillardagi saytga havolani UTM bilan qo'ying, aks holda analitikada "To'g'ridan-to'g'ri" bo'lib ko'rinadi: Instagram — `https://<domen>/uz?utm_source=instagram`, Telegram kanal — `?utm_source=telegram`, Google Business — `?utm_source=google_business`, Yandex — `?utm_source=yandex_maps`. Tekshiruv: `curl -s https://<domen>/robots.txt` da `Sitemap:` bor; `curl -s https://admin.<domen>/robots.txt` → `Disallow: /`; `curl -s -o /dev/null -w '%{http_code}' https://admin.<domen>/sitemap.xml` → `404`. Ishga tushgach sitemap ni Google Search Console va Yandex Webmaster ga yuboring.
- **To'lovlar (Stage 8, F22):**
  - **Master kalit (bir marta):** `openssl rand -base64 32` → `web.env` ga `PAYMENT_MASTER_KEYS=k1:<natija>` va `PAYMENT_MASTER_KEY_ID=k1`. Faqat web konteynerga (tools/bot ga emas). Nusxasini oflayn (zaxira shaxsiy kaliti yonida) saqlang: yo'qolsa barcha do'konlar kalitlarini qayta kiritadi. **Almashtirish:** `k2:<yangi>` ni qo'shing (`k1:...,k2:...`), `PAYMENT_MASTER_KEY_ID=k2`, ilovani qayta ishga tushiring; yangi kalitlar k2 bilan yoziladi, eskilari k1 bilan ochiladi — k1 ni hamma do'kon kalitini yangilagandan keyin olib tashlang.
  - **Webhook manzillari (do'kon kabinetida ko'rinadi):** `https://<domen>/api/pay/payme/<store_id>` va `https://<domen>/api/pay/click/<store_id>` — do'kon ularni Payme / Click kabinetiga yozadi. Payme da hisob (account) maydoni nomi: `payment_id`. Proxy bu yo'llarni **sayt domenida** o'tkazsin (`/api/internal/` kabi yopilmasin), tana chegarasi 2 MB yetadi (ilova o'zi 16 KB / 8 KB da kesadi).
  - **IP ro'yxati (ixtiyoriy, tavsiya):** provayder bergan IP lar `PAYME_ALLOWED_IPS` / `CLICK_ALLOWED_IPS` ga (vergul bilan, CIDR mumkin). Faqat `X-Real-IP` to'g'ri ishlasa yoqing (yuqoridagi tekshiruv), aks holda hamma webhook 403 oladi.
  - **Solishtirish (har 5 daqiqada):** host cron: `*/5 * * * * cd /opt/mall/infra/prod && docker compose --env-file .env run --rm payments >> /var/log/mall-payments.log 2>&1` (`payments` servisi — tools image, faqat `web.env`, sxema egasining paroli yo'q). Chiqish kodi 2 = ATMOS javob bermadi (keyingi safar qayta urinadi), 1 = xato — logni tekshiring.
  - **Tekshiruv (deploydan keyin):** `curl -s -X POST https://<domen>/api/pay/payme/00000000-0000-4000-8000-000000000000 -d '{"id":1,"method":"CheckTransaction","params":{}}'` → `-32504` xatosi (kalitsiz); `GET` → `405`. Keyin bitta do'kon kabinetida sandbox kaliti bilan "Sinab ko'rish" (1 000 so'm) → holat "To'langan" va kalit "sinovdan o'tdi".
  - **Markaz tugmasi:** haqiqiy buyurtma to'lovlari do'kon ruxsatlaridagi "To'lovlar yoqilgan" bilan yoqiladi (sukut: o'chiq; yuristlar roziligidan keyin, #89).
  - **Orqaga qaytarish:** to'lov jadvallari faqat qo'shiladi; 0.7.0 ga qaytsangiz jadvallar qoladi (eski kod ularni ishlatmaydi), webhooklar 404 oladi va provayder qayta urinadi — shuning uchun to'lov ochiq do'konlar bo'lsa, qaytishdan oldin ularni admin "To'lovlar" da vaqtincha bekor qiling yoki tezda 0.8.0 ga qayting.
- **Buyurtmalar va SMS (Stage 10, F23, F26):**
  - **SMS (Eskiz.uz, dasturchi tanlovi 2026-12-23):** `web.env` ga `SMS_PROVIDER=eskiz`, `ESKIZ_EMAIL`, `ESKIZ_PASSWORD` (Eskiz kabinetidagi API paroli) va `ESKIZ_FROM` (tasdiqlangan jo'natuvchi nomi; bo'sh = `4546`, umumiy sinov raqami). Token 30 kun yashaydi, ilova uni o'zi oladi va yangilaydi. **Oldindan:** Eskiz kabinetida xabar matnlarini tasdiqlating: `POYTAXT: kirish kodi 123456. Hech kimga aytmang.` va `POYTAXT: код для входа 123456. Никому не сообщайте.` (hisob sinov rejimida bo'lsa Eskiz faqat o'zining sinov matnini yuborishi mumkin — kabinetda tekshiring). **Tekshiruv:** o'z raqamingiz bilan `/uz/login`. SMS kelmasa web logida `sms: Eskiz ...` qatorini qarang (u yerda raqam va kod yozilmaydi). Sinov serverida SMS siz: `SMS_PROVIDER=log` va `SMS_DEV_LOG=1` — kod server logiga chiqadi.
  - **Muddat o'tgan buyurtmalar:** yuqoridagi `payments` cron (har 5 daqiqada) to'lanmagan (15 daqiqa) va olib ketilmagan (72 soat) buyurtmalarni bekor qiladi va bronni qaytaradi — cron ishlamasa mahsulot "bron" holatida qolib ketadi. Log qatorida `ordersExpired` soni bor.
  - **Tekshiruv:** saytda `/uz/cart` va `/uz/login` → 200, `noindex`; `/uz/orders` kirmagan holda `/uz/login?next=...` ga yo'naltiradi. Kabinetda "Buyurtmalar" — do'kon ruxsatlarida "Olib ketish" yoki "Yetkazib berish" yoqilgan bo'lsa ochiladi.
  - **Orqaga qaytarish:** jadvallar faqat qo'shiladi; 0.9.0 ga qaytilsa sayt savat va buyurtmalarni ko'rsatmaydi, lekin ochiq buyurtmalarning broni qoladi — qaytishdan oldin admin ochiq buyurtmalar sonini tekshiring (`SELECT count(*) FROM orders WHERE status IN ('pending_payment','new','ready')`) va xaridorlarga xabar bering.
- **Qaytarish rasmlari (Stage 12):** `MEDIA_ROOT/private/returns/` — xaridorlarning shaxsiy rasmlari; zaxiraga kiradi (butun `MEDIA_ROOT`), lekin reverse proxy uni **hech qachon** to'g'ridan-to'g'ri bermasin (faqat `public/` beriladi). Rasm faqat `/api/returns/{id}/photo` orqali, sessiya bilan.
- **Kassa va xodimlar (Stage 13):** yangi migratsiya `20270101090000_till_staff` (xodimlar, rollar, sotuvda KPI, qaytarishlar sotuvga bog'lanadi) — `prisma migrate deploy` bilan. Yangi env yo'q. Orqaga qaytarishda: 0.12.0 obrazi qaytarish so'rovini `sale_id` siz yozadi, yangi sxema esa uni rad etadi — shuning uchun 0.13.0 dan orqaga qaytish faqat bazani migratsiyadan oldingi zaxiradan tiklash bilan (DEPLOY dagi tiklash bo'limi).
- **Hisobotlar va review tuzatishlari (Stage 14, 1.0.0):** migratsiyalar `20270102090000_store_customers` (funksiya) va `20270103090000_review_fixes` (`customer_by_phone` o'chiriladi, `returns_customer_guard` trigger). Yangi env yo'q. CSV eksport `/api/cabinet/*-export` — reverse proxy ularni keshlamasin (javobda `Cache-Control: private, no-store` bor). Orqaga 0.13.0 ga: 0.13.0 obrazi `customer_by_phone` ni chaqiradi — kassada telefon kiritilsa sotuv xato beradi; shuning uchun orqaga qaytishda funksiyani qayta yarating (0.13.0 migratsiyasidagi `CREATE FUNCTION customer_by_phone …`) yoki bazani zaxiradan tiklang.
- **Fiskal cheklar (Stage 11, F30):**
  - Payme chekni o'zi chiqaradi (do'kon Payme kabinetida virtual kassani ulagan bo'lishi kerak). Click cheklarini `payments` cron (har 5 daqiqada) yuboradi; Click Merchant API manzili `CLICK_MERCHANT_API_URL` (bo'sh = `https://api.click.uz/v2/merchant`). Proxy/firewall serverdan shu manzilga chiqishga ruxsat bersin.
  - Log qatorida `fiscal: {sent, issued, failed}`. `failed` > 0 bo'lsa admin "To'lovlar" → "Fiskal cheklar" ni oching: xato matni bor; "Qayta yuborish" yoki do'kon kassasida chiqargach "Do'kon chiqardi".
  - **Jonli yoqishdan oldin:** #92 ni sandboxda tekshiring (Click maydonlari va `payment_id`), bitta sinov buyurtmasi → chek havolasi xaridor sahifasida ko'rinadi.
  - **Orqaga qaytarish:** jadval va ustunlar faqat qo'shiladi; 0.10.0 ga qaytilsa navbatdagi Click cheklari yuborilmaydi — keyin 0.11.0 qaytganda ishchi ularni yuboradi (qatorlar saqlanadi).
- **Media:** R1 da (bitta server) `/media/*` ni ilovaning o'zi beradi (`src/app/media`: qat'iy yo'l tekshiruvi, `Range`, 30 kunlik kesh) — Caddy uni oddiy proxy qiladi. `originals/` hech qachon tashqariga chiqmaydi (ilova faqat WebP nusxalarni beradi). Keyin CDN qo'shilsa, `/media/` ni u keshlaydi.
- **Caddy (Stage 7 D):** yuqoridagi talablar `infra/prod/Caddyfile` da bajarilgan: `X-Real-IP` va `X-Forwarded-Host` ni Caddy o'zi yozadi (mijozniki qabul qilinmaydi), `/api/internal/*` → 404, tana chegaralari (reklama 100 MB, rasm 32 MB, qolgani 2 MB), `/screen-sw.js` keshlanmaydi, `bot.<domen>` da faqat `/telegram/webhook`, `Strict-Transport-Security: max-age=31536000; includeSubDomains` (brauzer bir yil davomida faqat HTTPS bilan ochadi; `preload` hozircha yo'q — undan chiqish qiyin, ishga tushgandan keyin hal qilinadi). Lokal sinov (2026-12-20, `localhost` sertifikati bilan): soxta `X-Forwarded-Host: admin...` sayt javobini qaytardi, `/api/internal/...` 404, `/api/e` ga 3 MB → 413, `/api/admin/ads` ga 3 MB → ilovaning 403 i (chegara o'tkazdi).
- **1.1.0–1.4.0 (chala talablar):** migratsiyalar `20270105090000_customer_rights`, `20270106090000_category_kpi`, `20270107090000_order_steps_serials`, `20270108090000_campaigns` — hammasi `prisma migrate deploy` bilan, yangi env yo'q.
  - Aksiya SMS larini `payments` cron (har 5 daqiqada, 100 tagacha, faqat 9:00–21:00) yuboradi; log qatorida `campaigns: {sent, failed}`. Botga ulanganlarga xabarni bot o'zi olib yuboradi (har 30 soniyada `/api/internal/bot/outbox`), shuning uchun `TELEGRAM_BOT_USERNAME` ni faqat bot ishlab turganda to'ldiring.
  - **Orqaga qaytarish:** jadval va ustunlar qo'shiladi, 1.0.4 obrazi yangi sxema bilan ishlaydi. Faqat o'chirilgan mijozlar (`erased:`) qaytmaydi: ularning ma'lumoti eski zaxiralarda 14 kungacha turadi, zaxiradan tiklasangiz `customer_erasures` dagilarni qayta o'chiring.
- **1.4.1 (review tuzatishlari):** migratsiya `20270109090000_review_fixes_1_4`; `campaign_approve` funksiyasi yangi parametr oldi, shuning uchun 1.4.0 obraziga qaytilsa aksiya xabarini tasdiqlash xato beradi (qolgani ishlaydi). `payments` cron logida endi `pruned` ham bor (o'chirilgan eski kodlar va sessiyalar).

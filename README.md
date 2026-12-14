<h1 align="center">POYTAXT Digital Mall</h1>

<p align="center">
  «Poytaxt» savdo majmuasi (Toshkent) uchun raqamli portal: xaridorlarga sayt, markaz xodimlariga superadmin paneli, do'konlarga kabinet.<br>
  <sub>Versiya 0.1.0 · web · Next.js 16, PostgreSQL 16, Prisma 7, Better Auth</sub>
</p>

<p align="center"><a href="#2-qism-dasturchilar-uchun">Dasturchilar uchun</a> · Live demo: hali yo'q (Faza 5)</p>

---

# 1-qism: mahsulot

## Muammo

Savdo majmuasiga kelgan odam kerakli do'kon qaysi qavatda ekanini bilmaydi va qidirib vaqt yo'qotadi. Majmuada aksiyalarni e'lon qiladigan raqamli vitrina yo'q, ijarachilar o'z ma'lumotlarini o'zlari yangilay olmaydi, ma'muriyat esa qaysi do'kon va aksiya qiziqish uyg'otayotganini bilmaydi.

Portal buni uch qismda hal qiladi: xaridor uchun sayt (do'konlar, xarita, aksiyalar), markaz uchun superadmin paneli va har do'kon uchun kabinet. Hozir (0.1.0) poydevor tayyor: uchta kirish nuqtasi, uch til, himoyalangan baza va xodimlar kirishi. Katalog, xarita va bot keyingi bosqichlarda (`docs/STAGES.md`).

## Dizayn konsepti (kunduzgi)

> Bu hali konsept: rasmlar dizayn yo'nalishini ko'rsatadi, ilovada keyingi bosqichda (Stage 2) quriladi. Do'kon nomlari to'qima, demo ma'lumot.

<img src="docs/screenshots/design-v2-day-site.png" alt="Kunduzgi dizayn: saytning bosh sahifasi, ochiq fon, qidiruv va aksiya kartasi" width="100%">

Ochiq fon, qora matn va yorqin urg'u ranglar; tugma va kartalar shaffof oyna (glass) uslubida. Har aksiyada do'kon, qavat va do'kon raqami yozilgan, "Yo'lni ko'rsatish" tugmasi xaritaga olib boradi.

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

## Uchta kirish nuqtasi, uchta til

<img src="docs/screenshots/stage2-home-day-uz.png" alt="Saytning bosh sahifasi kunduzgi dizaynda, o'zbek lotin tilida" width="100%">

Kechqurun (18:00 dan) yoki telefonda qorong'i rejim yoqilganda sayt o'zi tungi rangga o'tadi; yuqoridagi tugma bilan qo'lda ham almashtiriladi.

<img src="docs/screenshots/stage2-home-night-uz.png" alt="Saytning bosh sahifasi tungi rejimda" width="100%">

Bitta ilova uchta manzilda ishlaydi: `[domen]` (sayt), `admin.[domen]` (superadmin paneli), `kabinet.[domen]` (do'kon kabineti). Har manzil faqat o'z bo'limini ochadi va o'z cookie sini saqlaydi. Interfeys o'zbek lotin (`/uz`), o'zbek kirill (`/cy`) va rus (`/ru`) tillarida.

## Xodimlar faqat taklif bilan va 2FA bilan kiradi

<img src="docs/screenshots/stage1c-admin-2fa-setup-uz.png" alt="Ikki bosqichli himoyani yoqish: QR kod va zaxira kodlar" width="100%">

Ro'yxatdan o'tish yo'q: xodim hisobini superadmin ochadi. Markaz xodimlari uchun 2FA (authenticator ilovasidagi kod) majburiy, telefon yo'qolsa 10 ta bir martalik zaxira kod bor. Do'kon egasi admin paneliga, markaz xodimi do'kon kabinetiga kira olmaydi. Parolni taxmin qilish daqiqasiga 5 urinish bilan cheklangan.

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
- `GET /health` — `{"status":"ok","version":"0.1.0","db":"ok"}`.

## Lokal ishga tushirish

```bash
git clone https://github.com/abdullaevmirshohid97-hue/mall-portal.git && cd mall-portal
git config core.hooksPath scripts/git-hooks   # sir, .env yoki kalit fayli commitga kirmasin
cp infra/.env.example infra/.env          # uzun tasodifiy parollar yozing
docker compose -f infra/docker-compose.dev.yml --env-file infra/.env up -d
cd web && cp .env.example .env            # ulanishlar, BETTER_AUTH_SECRET, ADMIN_ORIGIN, CABINET_ORIGIN
npm install && npm run db:deploy
npm run staff:create -- --email boss@example.uz --name "Ism" --role superadmin
npm run dev                               # http://localhost:3000, http://admin.localhost:3000
npm test && npm run test:db               # unit va DB testlari
cd .. && python -m unittest discover -s scripts/tests   # hook testlari
```

Claude Code ni repo ildizida (`mall-portal/`) oching: `.claude/settings.json` dagi hooklar (prompt logi, sir tekshiruvi) faqat shunda ishlaydi.

Batafsil: [web/README.md](web/README.md).

## Deploy

Hali yo'q. Faza 5 da [docs/DEPLOY.md](docs/DEPLOY.md) to'ldiriladi (rollback bilan).

## Hujjatlar

[PRD](docs/PRD.md) · [Arxitektura](docs/ARCHITECTURE.md) · [Bosqichlar](docs/STAGES.md) · [Qarorlar](docs/decisions.md) · [Changelog](CHANGELOG.md) · [Ochiq savollar](docs/OPEN_QUESTIONS.md)

<sub>Mohirdev end-to-end shabloni asosida qurilgan, qarang: guide/README.md.</sub>

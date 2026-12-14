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

## Uchta kirish nuqtasi, uchta til

<img src="docs/screenshots/stage1-site-uz.png" alt="Saytning bosh sahifasi, o'zbek lotin tilida" width="100%">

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
cp infra/.env.example infra/.env          # uzun tasodifiy parollar yozing
docker compose -f infra/docker-compose.dev.yml --env-file infra/.env up -d
cd web && cp .env.example .env            # ulanishlar, BETTER_AUTH_SECRET, ADMIN_ORIGIN, CABINET_ORIGIN
npm install && npm run db:deploy
npm run staff:create -- --email boss@example.uz --name "Ism" --role superadmin
npm run dev                               # http://localhost:3000, http://admin.localhost:3000
npm test && npm run test:db               # unit va DB testlari
```

Batafsil: [web/README.md](web/README.md).

## Deploy

Hali yo'q. Faza 5 da [docs/DEPLOY.md](docs/DEPLOY.md) to'ldiriladi (rollback bilan).

## Hujjatlar

[PRD](docs/PRD.md) · [Arxitektura](docs/ARCHITECTURE.md) · [Bosqichlar](docs/STAGES.md) · [Qarorlar](docs/decisions.md) · [Changelog](CHANGELOG.md) · [Ochiq savollar](docs/OPEN_QUESTIONS.md)

<sub>Mohirdev end-to-end shabloni asosida qurilgan, qarang: guide/README.md.</sub>

# web — Next.js ilova (sayt, superadmin paneli, do'kon kabineti)

Bitta ilova uchta manzilda ishlaydi (`docs/ARCHITECTURE.md` 1.1):

| Lokal manzil | Bo'lim |
|---|---|
| http://localhost:3000 | Sayt (mijozlar) |
| http://admin.localhost:3000 | Superadmin paneli |
| http://kabinet.localhost:3000 | Do'kon kabineti |

`*.localhost` Chrome va Firefox da avtomatik shu kompyuterga (loopback) ochiladi. Dev server faqat `localhost` da tinglaydi — tarmoqdagi boshqa qurilmalardan ochilmaydi.

```bash
npm install
npm run dev      # ishlab chiqish
npm test         # unit testlar (vitest)
npm run lint
npm run build && npm start
```

Til URL da: `/uz` (lotin), `/cy` (kirill, `lang="uz-Cyrl"`), `/ru`. Tilsiz manzil brauzer tiliga qarab yo'naltiriladi.
Yo'naltirish qoidalari: `src/proxy.ts` va `src/lib/routing.ts`.

## Baza (PostgreSQL, Docker)

```bash
# repo ildizida, bir marta: infra/.env.example -> infra/.env (uzun tasodifiy parollar)
docker compose -f infra/docker-compose.dev.yml --env-file infra/.env up -d

# web/ ichida: web/.env.example -> web/.env (db_app va db_migrator ulanishlari)
npm run db:deploy   # migratsiyalarni qo'llash (db_migrator)
npm run test:db     # RLS va audit log integratsiya testlari
```

- `DATABASE_URL` — `db_app` (ilova): RLS ga bo'ysunadi, jadval o'chira olmaydi.
- `MIGRATION_DATABASE_URL` — `db_migrator`: faqat migratsiya uchun.
- Baza bilan ishlash faqat `src/server/db.ts` dagi `withDbContext()` orqali: u har tranzaksiyaga foydalanuvchi va do'kon kontekstini qo'yadi.

## Xodimlar kirishi (Better Auth)

`web/.env` ga qo'shing: `BETTER_AUTH_SECRET` (`openssl rand -base64 32`), `ADMIN_ORIGIN=http://admin.localhost:3000`, `CABINET_ORIGIN=http://kabinet.localhost:3000`.

```bash
# birinchi superadmin (qolgan xodimlar: admin → Xodimlar → "Xodimni taklif qilish" havolasi)
npm run staff:create -- --email boss@example.uz --name "Ism Familiya" --role superadmin
# rollar: superadmin; content_manager yoki analyst (staff turi, ichki rol) -> admin.*; tenant -> kabinet.*
```

- Skript bir martalik parolni **bir marta** chiqaradi.
- Markaz xodimi birinchi kirishda `/security` sahifasida 2FA ni yoqadi (QR + 10 ta zaxira kod).
- Sessiya bilan bog'liq qoidalar: `src/server/auth-options.ts`, `src/server/auth.ts`, `src/lib/areas.ts`. Testlar: `src/server/auth.db.test.ts`.


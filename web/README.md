# web — Next.js ilova (sayt, superadmin paneli, do'kon kabineti)

Bitta ilova uchta manzilda ishlaydi (`docs/ARCHITECTURE.md` 1.1):

| Lokal manzil | Bo'lim |
|---|---|
| http://localhost:3000 | Sayt (mijozlar) |
| http://admin.localhost:3000 | Superadmin paneli |
| http://kabinet.localhost:3000 | Do'kon kabineti |

`*.localhost` Chrome va Firefox da avtomatik `127.0.0.1` ga ochiladi.

```bash
npm install
npm run dev      # ishlab chiqish
npm test         # unit testlar (vitest)
npm run lint
npm run build && npm start
```

Til URL da: `/uz` (lotin), `/cy` (kirill, `lang="uz-Cyrl"`), `/ru`. Tilsiz manzil brauzer tiliga qarab yo'naltiriladi.
Yo'naltirish qoidalari: `src/proxy.ts` va `src/lib/routing.ts`.

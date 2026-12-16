# Deploy

> Faza 5. Boshqa odam shu fayl bo'yicha loyihani noldan ishga tushira olishi kerak.

- **Jonli havola:**
- **Hosting:**
- **Kerakli environment o'zgaruvchilar:** (`.env.example` ga qarang, haqiqiy qiymatlarni yozmang)

## Qadamlar
1.

## Reverse proxy talablari (yozilib boriladi; server hali yo'q — dasturchi 2026-12-16)

- **`X-Forwarded-Host` ni proxy o'zi yozsin:** `proxy_set_header X-Forwarded-Host $host;` (nginx). Ilova hududni (sayt / admin / kabinet) shu sarlavhadan aniqlaydi (`src/lib/routing.ts` `requestHost`), chunki Next server action redirect'ini ichki so'rov bilan chizadi va unda `Host` = Node serverning o'zi bo'ladi. Proxy bu sarlavhani ustidan yozmasa, mijoz uni o'zi tanlay oladi.
- **`X-Real-IP`:** rate limit va sessiya IP si shundan o'qiladi (`proxy_set_header X-Real-IP $remote_addr;`).
- **`SITE_ORIGIN`:** QR stikerlarga bosiladigan sayt manzili (`https://<domen>`); bo'sh bo'lsa `ADMIN_ORIGIN` dan `admin.` olib tashlanadi. Stiker chop etilgandan keyin domen o'zgarsa, eski stikerlar uchun eski domendan yangisiga `/q/*` redirect qoldiring.
- **Media:** `MEDIA_ROOT/public` ni proxy to'g'ridan-to'g'ri `/media/` sifatida bersin; `originals/` hech qachon tashqariga chiqmasin.

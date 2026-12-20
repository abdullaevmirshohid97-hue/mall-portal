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
- **`SITE_ORIGIN`:** QR stikerlarga bosiladigan sayt manzili (`https://<domen>`); bo'sh bo'lsa `ADMIN_ORIGIN` dan `admin.` olib tashlanadi. Stiker chop etilgandan keyin domen o'zgarsa, eski stikerlar uchun eski domendan yangisiga `/q/*` redirect qoldiring.
- **Media:** `MEDIA_ROOT/public` ni proxy to'g'ridan-to'g'ri `/media/` sifatida bersin; `originals/` hech qachon tashqariga chiqmasin.

# Kiosk qobig'i (Ubuntu 24.04 LTS) — Stage 5 B3

Kiosk oddiy brauzer emas: kompyuter yonadi, o'zi yuklanadi va to'g'ridan-to'g'ri
`ekran.<domen>` sahifasini to'liq ekranda ochadi. Ish stoli, terminal, sozlamalar
oynasi, boshqa sayt yo'q. Brauzer yiqilsa yoki qotib qolsa, o'zi qayta ishga tushadi.

```
BIOS (parol, faqat ichki disk) → GRUB (menyu yashirin, tahrir parolli)
  → systemd → poytaxt-kiosk.service (kiosk foydalanuvchisi, tty1)
      → cage (bitta oynali Wayland kompozitor, VT almashtirish yo'q)
          → Chromium --kiosk  → https://ekran.<domen>/uz  (faqat shu origin ruxsat)
              → Next.js PWA: pleylist, kiosk xaritasi, Service Worker keshi
```

## Talablar va ular qayerda bajariladi

| Talab | Qanday | Fayl |
|---|---|---|
| Kiosk oddiy brauzer sifatida ishlamaydi | Chromium `--kiosk` (manzil satri, tablar, menyu yo'q) + boshqaruv siyosati: faqat ekran origini ochiladi (`URLBlocklist: *`), devtools, yuklab olish, chop etish, kengaytmalar, incognito, mehmon rejimi o'chiq. Sahifada uzoq bosish menyusi, matn belgilash, sudrash va zoom yo'q | `files/chromium-policy.json`, `files/poytaxt-kiosk-launch`, `web/src/components/screens/DeviceParts.tsx` (`DeviceGuard`) |
| OS avtomatik yuklanadi | GRUB menyusi yashirin, kutish 0 s; `graphical.target` | `install.sh` |
| Kiosk ilovasi avtomatik ishga tushadi | `poytaxt-kiosk.service` (systemd, tty1, PAM sessiya) | `files/poytaxt-kiosk.service` |
| Foydalanuvchi terminalga chiqa olmaydi | Ish stoli muhiti umuman o'rnatilmaydi: Ctrl+Alt+T, sozlamalar, fayl menejeri yo'q. `cage` VT almashtirishga ruxsat bermaydi (`-s` yo'q), boshqa konsollarda login yo'q (`NAutoVTs=0`), Ctrl+Alt+Del va debug-shell yopiq, SysRq o'chiq. `kiosk` foydalanuvchisida parol, shell va sudo yo'q | `install.sh` |
| Ilova yiqilsa qayta ishga tushadi | `Restart=always` (3 s), cheksiz urinish; watchdog har minut: xizmat ishlamasa, brauzer jarayoni yo'q bo'lsa yoki RAM < 200 MB bo'lsa qayta ishga tushiradi; tizim butunlay qotsa — apparat watchdog (30 s) qayta yuklaydi; har kecha 03:30 da (ekranlar uxlayotganda) brauzer yangilanadi. "Sahifalarni tiklash?" oynasi chiqmaydi | `files/poytaxt-kiosk-watchdog*`, `files/poytaxt-kiosk-nightly.*` |
| Internet uzilganda oxirgi xarita va katalog ishlaydi | Service Worker: sahifa va pleylist (network-first), reklama fayllari, do'kon logolari/rasmlari (cache-first, 600 tagacha); xarita sahifa HTML ichida keladi. Profil `--incognito` emas, kesh qayta ishga tushishda saqlanadi | `web/public/screen-sw.js` (Stage 5 B/C) |
| Har bir kiosk alohida Device ID bilan | Admin panelda ekran qo'shiladi → bir martalik 8 xonali kod → kioskda kiritiladi (ekrandagi raqam tugmalari bilan) → qurilmaga alohida token (`__Host-` cookie, HttpOnly, Secure) | Stage 5 A, `web/src/server/screens.ts` |
| Masofaviy yangilash | Ilova: serverga deploy qilinsa, kiosklar keyingi pleylist so'rovida (≤ 60 s) yangi versiyani oladi. OS: `unattended-upgrades` xavfsizlik yangilanishlari, kerak bo'lsa 04:30 da qayta yuklash. Chromium snap: faqat 04:00–05:00 da yangilanadi. Qo'shimcha: SSH (faqat kalit bilan, ixtiyoriy) | `install.sh` |
| Monitoring | Admin "Ekranlar": har bir qurilma oxirgi marta qachon ko'ringan; "Statistika": ko'rsatishlar, kiosk ochilishi, marshrutlar, QR. Qurilmada: `journalctl -t poytaxt-watchdog` | Stage 5 A/D |
| Admin paneldan qurilmani bloklash | "Ekranlar" → "Uzish" (shu ekranning barcha tokenlari bekor) yoki ekranni o'chirish; kiosk ≤ 60 s ichida ulash sahifasiga qaytadi | Stage 5 A |
| Qurilmalar o'rtasida ma'lumot ajratilgan | Postgres RLS `app.screen_id` bo'yicha: qurilma faqat o'z ekrani, o'z pleylisti va reklamalarini ko'radi, faqat o'z statistikasini yozadi | migratsiyalar `20261220…`–`20261223…` |
| Restricted user + hardened OS | `kiosk` (parolsiz, `nologin`, sudo yo'q), USB disklar bloklangan (klaviatura/sensor ishlaydi), `ufw`: kirish yopiq (SSH yoqilsa faqat 22, ixtiyoriy tarmoqdan), jurnal 200 MB bilan cheklangan | `install.sh` |

Chek printeri, to'lov terminali va boshqa tashqi qurilmalar yo'q (dasturchi, 2026-12-20):
hamma narsa veb-texnologiyada.

## O'rnatish

1. Ubuntu 24.04 LTS **Server** (minimal) o'rnating. Ish stoli (Desktop) versiyasini
   emas: unda Ctrl+Alt+T, sozlamalar va GNOME bor — biz ularni umuman o'rnatmaymiz.
2. Repodagi `infra/kiosk` papkasini kioskga ko'chiring (USB orqali o'rnatish paytida
   yoki `scp`).
3. Ishga tushiring:

   ```bash
   sudo ./install.sh --url https://ekran.<domen>/uz \
        --ssh-key ./admin.pub --ssh-from 10.0.5.0/24 \
        --grub-hash ./grub.hash
   ```

   - `--url` — majburiy, faqat `https://`. Laboratoriyada `--allow-http` faqat shu
     kompyuterning o'zi uchun ishlaydi (`http://localhost` yoki `http://127.x.x.x`):
     boshqa `http://` manzilda brauzer `Secure` qurilma cookie'sini saqlamaydi va ekran
     ulanmaydi. Lab serveri uchun ichki CA sertifikati bilan `https` ishlating.
   - `--ssh-key` — bo'lmasa SSH butunlay o'chiriladi (masofaviy kirish yo'q).
   - `--grub-hash` — `grub-mkpasswd-pbkdf2` chiqargan `grub.pbkdf2.sha512…` qatori;
     usiz klaviatura ulagan odam GRUB da `init=/bin/sh` yozib root bo'lishi mumkin.
   - `--restart-at` — kechki qayta ishga tushirish vaqti (standart 03:30), ekranlar
     uxlaydigan soatlar ichida bo'lsin (`SCREEN_SLEEP_HOURS`, #85).
4. BIOS/UEFI: parol qo'ying, faqat ichki diskdan yuklash, USB dan yuklashni o'chiring.
5. Ubuntu o'rnatishda yaratilgan foydalanuvchini qulflang: `sudo passwd --lock <u>`.
6. `sudo reboot` → kiosk ulash sahifasini ochadi. Admin panel → Ekranlar → kod oling →
   kioskdagi raqam tugmalari bilan kiriting.

## Tekshiruv ro'yxati (haqiqiy qurilmada)

`install.sh` Ubuntu 24.04 konteynerida sinab ko'rildi (shellcheck toza, kirish
tekshiruvlari, yaratilgan fayllar, `systemd-analyze verify`). Konteynerda snap,
grafika va sensor yo'q, shuning uchun quyidagilarni **haqiqiy kioskda** tekshiring va
natijani `docs/STAGES.md` ga yozing:

- [ ] Yoqilgandan keyin ≤ 60 s da ekran sahifasi to'liq ekranda ochiladi, hech qanday oyna yo'q.
- [ ] USB klaviatura: Ctrl+Alt+T, Ctrl+Alt+F2…F6, Alt+Tab, Alt+F4, Ctrl+N, Ctrl+T, Ctrl+Shift+I, F12, Ctrl+P, Ctrl+O, Ctrl+S — hech biri boshqa oyna yoki konsol ochmaydi. (Ctrl+W yoki Alt+F4 brauzerni yopsa, 3 s da qayta ochiladi.)
- [ ] Ctrl+Alt+Del qayta yuklamaydi; quvvat tugmasining qisqa bosilishi o'chirmaydi.
- [ ] Sensorda uzoq bosish menyu ochmaydi, ikki barmoq bilan zoom bo'lmaydi.
- [ ] `sudo pkill -f chrome` (SSH dan) → ≤ 5 s da qayta ochiladi, "Sahifalarni tiklash" yo'q.
- [ ] `sudo systemctl stop poytaxt-kiosk` → watchdog ≤ 1 min da qayta yoqadi.
- [ ] Tarmoq kabelini chiqaring → reklama davom etadi, kioskda qidiruv va marshrut ishlaydi; qayta yoqing → admin "oxirgi ko'rinish" yangilanadi.
- [ ] Admin panelda "Uzish" → kiosk ≤ 60 s da ulash sahifasiga qaytadi.
- [ ] USB fleshka ulansa hech narsa ochilmaydi (`lsblk` da ko'rinmaydi).
- [ ] Rasm almashishi ≤ 20 ms (`data-last-swap-ms`, STAGES.md Stage 5) shu qurilmada qayta o'lchansin.
- [ ] Siyosat o'qilganini tekshirish: `sudo -u kiosk` emas, SSH dan `cat /etc/chromium-browser/policies/managed/poytaxt.json`; kioskda boshqa sayt manzili ochilmasligi (masalan reklama ichidagi havola) — "bloklangan" sahifa chiqadi.

## Xizmat buyruqlari (SSH, `kioskadmin`)

```bash
journalctl -u poytaxt-kiosk -b           # brauzer jurnali
journalctl -t poytaxt-watchdog           # watchdog nima qildi
sudo systemctl restart poytaxt-kiosk     # brauzerni qayta ochish
sudoedit /etc/poytaxt-kiosk/kiosk.env    # URL ni o'zgartirish (va siyosatdagi origin!)
```

URL domeni o'zgarsa, `install.sh` ni yangi `--url` bilan qayta ishga tushiring:
u env faylini va Chromium siyosatini birga yangilaydi.

## Ma'lum cheklovlar

- Sahifa qotib qolsa-yu, brauzer jarayoni tirik bo'lsa, mahalliy watchdog buni
  ko'rmaydi; admin paneldagi "oxirgi ko'rinish" eskiradi → SSH orqali
  `systemctl restart poytaxt-kiosk`. Har kecha qayta ishga tushirish ham buni tozalaydi.
- Chromium snap siyosat papkasi (`/etc/chromium-browser/policies/managed`) haqiqiy
  qurilmada tekshirilishi kerak (yuqoridagi ro'yxat).
- Porteus Kiosk muqobil sifatida ko'rib chiqildi: tayyor, lekin yopiq konfiguratsiya
  xizmati va pullik masofaviy boshqaruv; Ubuntu 24.04 LTS 2029 yilgacha bepul
  xavfsizlik yangilanishlari oladi va bizning skript ochiq (decisions.md).

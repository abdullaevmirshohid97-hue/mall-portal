# Arxitektura

> Faza 3 da to'ldiriladi (`RESEARCH.md` asosida). Har bir muhim tanlov `decisions.md` ga yoziladi.

## 1. Umumiy ko'rinish
```mermaid
flowchart LR
  User[Foydalanuvchi] --> FE[Frontend]
  FE --> BE[Backend / API]
  BE --> DB[(Database)]
```

## 2. Stack
| Qatlam | Texnologiya | Qaror (decisions.md) |
|---|---|---|
| Frontend | | |
| Backend | | |
| Database | | |
| Hosting | | |
| Auth | | |

## 3. Ma'lumotlar modeli
<Asosiy jadvallar/entitylar va ular orasidagi bog'lanish.>

## 4. Asosiy oqimlar (flows)
<Masalan: ro'yxatdan o'tish, mahsulot qidirish, admin kontent qo'shishi.>

## 5. Xavfsizlik
> 2026-12-14: bu bo'lim birinchi to'ldirildi (kalit hayot sikli va tekshiruv ro'yxati). 1–4 va 6-bo'limlar keyin.

### 5.1 Do'kon to'lov kalitining hayot sikli (PRD F31)

**Jadvallar (taklif):**

| Jadval | Maydonlar | Qoidalar |
|---|---|---|
| `payment_credentials` | `id`, `store_id`, `provider` (payme, click, …), `version` (1, 2, 3…), `status` (`pending` · `active` · `retired` · `revoked`), `secret_ciphertext`, `fingerprint` (ko'rsatish uchun oxirgi 4 belgi yoki xesh), `master_key_id`, `created_by`, `created_at`, `activated_at`, `retired_at`, `grace_until`, `revoked_at`, `revoked_by`, `revoke_reason` | Har `store_id + provider` uchun faqat **bitta** `active` (qisman unique indeks); `version` faqat o'sadi; sir hech qachon ochiq holda saqlanmaydi va qaytarilmaydi |
| `payment_credential_events` | `id`, `credential_id`, `store_id`, `event` (`created` · `tested` · `activated` · `retired` · `revoked` · `grace_expired`), `actor_id`, `at`, `ip`, `reason` | Faqat qo'shiladi (append-only): `UPDATE`/`DELETE` ruxsati yo'q; sir va uning qismi yozilmaydi |
| `transactions` | … + `credential_id` | Webhook aynan shu tranzaksiya yaratilgan kalit versiyasi bilan tekshiriladi |

**Holatlar:**
```mermaid
stateDiagram-v2
  [*] --> pending: yangi kalit kiritildi
  pending --> active: sandbox test o'tdi + 2FA tasdiq
  pending --> revoked: bekor qilindi
  active --> retired: yangi versiya faollashdi
  active --> revoked: sizib chiqdi / shubha
  retired --> revoked: muddat tugadi yoki bekor qilindi
  revoked --> [*]
```

**Almashtirish (rotation):** yangi versiya `pending` → provayderga test so'rovi → 2FA bilan faollashtirish →
eski versiya `retired`: yangi to'lov yaratmaydi, faqat eski tranzaksiyalar webhookini `grace_until` gacha
tekshiradi (**ASSUMPTION**: 72 soat, #33), keyin `revoked`.

**Bekor qilish (revocation):** darhol `revoked`; shu do'kon va provayder bo'yicha yangi to'lovlar
yangi `active` kalit paydo bo'lguncha to'xtaydi; bekor qilingan kalit bilan imzolangan webhook rad
etiladi va superadmin hamda do'kon egasiga ogohlantirish boradi. Kalit sizib chiqsa, tartib:
**bekor qilish → provayder kabinetida kalitni yangilash → yangi versiyani kiritish → tekshirilgan
oxirgi tranzaksiyalarni solishtirish (reconciliation)**.

**Tarix:** `payment_credential_events` superadminga va (F29 ruxsati bo'lsa) do'kon egasiga ko'rinadi;
har hodisa umumiy audit jurnaliga (F11) ham yoziladi.

**Shifrlash:** envelope encryption — har sir alohida ma'lumot kaliti bilan shifrlanadi, u esa
`.env` dagi master kalit bilan; `master_key_id` master kalitni ham versiyalab almashtirishga imkon beradi.

### 5.2 Xavfsizlik tekshiruv ro'yxati (security checklist)

Har band PRD talabi va bosqich bilan bog'langan. Stage tugaganda uning bandlari tekshiriladi.

| # | Band | PRD | Stage |
|---|---|---|---|
| S1 | Sirlar faqat `.env` da; `.env.example` bo'sh qiymatlar bilan; `NEXT_PUBLIC_*` da sir yo'q | NFR Xavfsizlik | 1 |
| S2 | HTTPS; xavfsiz cookie (`HttpOnly`, `Secure`, `SameSite`) | NFR Xavfsizlik | 1, 6 |
| S3 | Admin uchun majburiy 2FA; ijarachiga tavsiya | F14 | 1 |
| S4 | Login, OTP, forma va ochiq API da rate limiting | NFR Xavfsizlik | 1 |
| S5 | Rolga asoslangan kirish va do'kon ruxsatlari faqat serverda tekshiriladi; ijarachi izolyatsiyasi testlari | F10, F29, NFR Ijarachi izolyatsiyasi | 1, 2 |
| S6 | Kiritilgan ma'lumot tekshiriladi; SQL faqat parametrli; yuklangan rasm turi va hajmi tekshiriladi | NFR Xavfsizlik | 2 |
| S7 | Audit jurnali: kim, qachon, nimani o'zgartirdi | F11 | 6 |
| S8 | Bot webhook maxfiy tokeni tekshiriladi; bot token faqat `.env` da | F7 | 5 |
| S9 | Do'kon to'lov kalitlari shifrlangan (envelope), logga va brauzerga chiqmaydi | F22, F31 | 7 |
| S10 | Kalit versiyalari, bitta `active`, almashtirish va `grace_until` | F31 | 7 |
| S11 | Kalitni bekor qilish darhol ishlaydi; bekor qilingan kalit webhooki rad etiladi (test bilan) | F31 | 7 |
| S12 | Kalit tarixi append-only; o'zgartirish 2FA qayta tasdig'i bilan | F31, F14 | 7 |
| S13 | Webhook imzosi tranzaksiya kaliti bilan tekshiriladi; idempotentlik (bir webhook ikki marta ishlamaydi) | F22 | 7 |
| S14 | Summa serverda hisoblanadi; brauzerdan kelgan narxga ishonilmaydi | F22, F23 | 8 |
| S15 | Karta ma'lumoti bizda saqlanmaydi (faqat provayder sahifasi) | F22 | 7 |
| S16 | Shaxsiy ma'lumot: faqat zarur maydonlar, rozilik, o'chirish imkoni | NFR Shaxsiy ma'lumot | 2, 8 |
| S17 | Backup shifrlangan va tiklash sinab ko'rilgan | NFR Ishonchlilik | 6 |
| S18 | To'lov va auth kodi mustaqil review dan o'tadi; topilganlar yopiladi | AGENTS.md 7 | 11 |

## 6. Papkalar tuzilmasi

# Xarajatlar (Costs)

> Har sessiya oxirida AI bitta qator qo'shadi. Oxirida loyiha qancha vaqt va pulga tushganini bilasiz:
> buyurtmachi ham, ish beruvchi ham aynan shuni so'raydi.
> Tokenlar va narx vositadan olinadi (Claude Code: `/cost` yoki `/usage`, Codex: `/status`, Gemini CLI: `/stats`).
> Noma'lum bo'lsa `unknown` yoziladi, hech qachon o'ylab topilmaydi.

| Sana | Vosita / model | Faza | Vaqt (soat) | Tokenlar (in / out) | Narx ($) | Izoh |
|---|---|---|---|---|---|---|
| 2026-12-13 | Claude Code (cloud) / Claude Opus 5.5 | 1 | 0.6 | unknown | unknown | Brainstorm 1–2, TZ tahlili, PRD v0.2. Tokenlar bulut sessiyasida ko'rinmadi |
| 2026-12-15 | Claude Code (VS Code) / Claude Opus 5.5 | 4 | 1.1 | unknown | unknown | Hook tekshiruvi, docs_check tuzatishi (2 marta), dev server qayta ishga tushirildi, /health versiyasi VERSION dan. Tokenlar: dasturchi /cost bilan to'ldiradi |
| 2026-12-20 | Claude Code (VS Code) / Claude Opus 5.5 | 4 | 7.4 | unknown | unknown | Stage 4 review, 0.4.0; Stage 5 (ekranlar, kiosk), 0.5.0; Stage 6 bot, 0.6.0; Stage 7 A–E, mustaqil review, 0.7.0, PR #7. Tokenlar: dasturchi /cost bilan to'ldiradi |

**Jami:** 9.1 soat · unknown token · $unknown

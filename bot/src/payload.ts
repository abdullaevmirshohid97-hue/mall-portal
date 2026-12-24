// /start payloads (t.me/<bot>?start=…), up to 64 characters of A-Z a-z 0-9 _ -.
//   store-<slug>  the site's "Telegramda ochish" button (Stage 3)
//   qr-<code>     a QR sticker whose target is the bot (Stage 4; already counted)
//   link-<code>   the cabinet's "connect the bot" link (tenant mode)
//   me-<code>     the customer's "connect the bot" link (purchase history, F43)

export type StartPayload =
  | { kind: "none" }
  | { kind: "store"; slug: string }
  | { kind: "qr"; code: string }
  | { kind: "link"; code: string }
  | { kind: "me"; code: string };

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const QR = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/;
const LINK = /^[A-Za-z0-9_-]{24}$/;

export function parseStart(raw: string | undefined): StartPayload {
  const p = (raw ?? "").trim();
  if (!p || p.length > 64) return { kind: "none" };
  if (p.startsWith("store-") && SLUG.test(p.slice(6))) return { kind: "store", slug: p.slice(6) };
  if (p.startsWith("qr-") && QR.test(p.slice(3))) return { kind: "qr", code: p.slice(3) };
  if (p.startsWith("link-") && LINK.test(p.slice(5))) return { kind: "link", code: p.slice(5) };
  if (p.startsWith("me-") && LINK.test(p.slice(3))) return { kind: "me", code: p.slice(3) };
  return { kind: "none" };
}

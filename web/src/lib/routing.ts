// Host and locale routing rules shared by proxy.ts and the app.
// Pure functions only, so they can be unit-tested without Next.js.

export const LOCALES = ["uz", "cy", "ru"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "uz";

// URL segment -> BCP 47 tag for <html lang> and hreflang.
// "cy" is only our URL segment; as a language tag it would mean Welsh.
export const HTML_LANG: Record<Locale, string> = {
  uz: "uz-Latn",
  cy: "uz-Cyrl",
  ru: "ru",
};

export const AREAS = ["site", "admin", "cabinet", "screen"] as const;
export type Area = (typeof AREAS)[number];

// Subdomain prefix -> app area. Everything else is the public site.
const AREA_BY_SUBDOMAIN: Record<string, Area> = {
  admin: "admin",
  kabinet: "cabinet",
  // Screens and kiosks sign in as devices, not people (Stage 5, ARCHITECTURE 1.1).
  ekran: "screen",
};

export function isLocale(value: string | undefined): value is Locale {
  return value !== undefined && (LOCALES as readonly string[]).includes(value);
}

/** "admin.example.uz:443" -> "admin"; "example.uz" -> "site". */
/**
 * The host the visitor asked for. X-Forwarded-Host first: when a server action
 * redirects, Next renders the target with an internal request whose Host is the
 * Node server itself (localhost:3000) and only X-Forwarded-Host keeps the real
 * one, so reading Host alone sent "/uz/stores/<id>" on admin. to the public
 * site (lessons 2026-12-16). In production the reverse proxy must overwrite
 * X-Forwarded-Host with the real host (docs/DEPLOY.md), so a visitor cannot pick it.
 */
export function requestHost(headers: { get(name: string): string | null }, known?: ReadonlySet<string>): string | null {
  const forwarded = headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  // Only one of our own hosts counts (independent review 2026-12-16): a made-up
  // value never reaches the area logic or a cache key. Not a substitute for the
  // proxy overwriting the header — see the deploy check in docs/DEPLOY.md.
  if (forwarded && (!known || known.size === 0 || known.has(forwarded.toLowerCase()))) return forwarded;
  return headers.get("host");
}

/** "http://admin.example.uz:3000" -> "admin.example.uz:3000"; the hosts our origins name. */
export function knownHosts(origins: readonly (string | undefined)[]): Set<string> {
  const out = new Set<string>();
  for (const o of origins) {
    if (!o) continue;
    try {
      out.add(new URL(o.trim()).host.toLowerCase());
    } catch {
      // A bad origin in the environment just adds nothing.
    }
  }
  return out;
}

export function resolveArea(host: string | null): Area {
  if (!host) return "site";
  const hostname = host.split(":")[0].toLowerCase();
  const first = hostname.split(".")[0];
  return AREA_BY_SUBDOMAIN[first] ?? "site";
}

/** Locale from the first path segment, or null if it is missing. */
export function localeFromPath(pathname: string): Locale | null {
  const first = pathname.split("/")[1];
  return isLocale(first) ? first : null;
}

/**
 * Pick a locale from the Accept-Language header.
 * Russian -> ru, Uzbek Cyrillic -> cy, anything else -> uz (default).
 */
export function pickLocale(acceptLanguage: string | null): Locale {
  if (!acceptLanguage) return DEFAULT_LOCALE;
  const tags = acceptLanguage
    .split(",")
    .map((part) => part.split(";")[0].trim().toLowerCase())
    .filter(Boolean);
  for (const tag of tags) {
    if (tag === "uz-cyrl" || tag.startsWith("uz-cyrl-")) return "cy";
    if (tag === "uz" || tag.startsWith("uz-")) return "uz";
    if (tag === "ru" || tag.startsWith("ru-")) return "ru";
  }
  return DEFAULT_LOCALE;
}

/**
 * Public path -> internal app path for an area.
 * "/uz/stores" on admin host -> "/uz/admin/stores".
 * The area folder is always inserted, so "/uz/admin" on the site host
 * becomes "/uz/site/admin" (404) and one host can never open another area.
 */
export function internalPath(area: Area, pathname: string): string {
  const [, locale, ...rest] = pathname.split("/");
  const tail = rest.join("/");
  return `/${locale}/${area}${tail ? `/${tail}` : ""}`;
}

/** The screens' origin: SCREEN_ORIGIN, else ADMIN_ORIGIN with "ekran." instead of "admin.". */
export function screenOrigin(explicit: string | undefined, adminOrigin: string | undefined): string {
  if (explicit?.trim()) return explicit.trim().replace(/\/$/, "");
  return (adminOrigin?.trim() || "http://admin.localhost:3000").replace("://admin.", "://ekran.").replace(/\/$/, "");
}

/** The public site's origin: SITE_ORIGIN, else ADMIN_ORIGIN without "admin.". */
export function siteOrigin(explicit: string | undefined, adminOrigin: string | undefined): string {
  if (explicit?.trim()) return explicit.trim().replace(/\/$/, "");
  return (adminOrigin?.trim() || "http://admin.localhost:3000").replace("://admin.", "://").replace(/\/$/, "");
}

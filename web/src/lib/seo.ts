// Search engines and the mall's own channels (Stage 7 C; PRD F28). Pure:
// robots.txt, sitemap.xml, JSON-LD and the channel links, shared by the
// routes, the site pages and tests.
import { HTML_LANG, LOCALES, type Area, type Locale } from "./routing";

// ------------------------------------------------------------- channels

export const CHANNELS = ["instagram", "telegram", "google", "yandex"] as const;
export type Channel = (typeof CHANNELS)[number];

/** The environment variable of each channel (DEPLOY.md). Not secrets: public profile links. */
export const CHANNEL_ENV: Record<Channel, string> = {
  instagram: "MALL_INSTAGRAM_URL",
  telegram: "MALL_TELEGRAM_CHANNEL_URL",
  google: "MALL_GOOGLE_BUSINESS_URL",
  yandex: "MALL_YANDEX_MAPS_URL",
};

/** Hosts a channel link may point at: a typo or a foreign site in the settings is left out. */
const HOSTS: Record<Channel, RegExp> = {
  instagram: /^(www\.)?instagram\.com$/,
  telegram: /^(t\.me|telegram\.me)$/,
  google: /^(g\.page|maps\.app\.goo\.gl|goo\.gl|business\.google\.com|(www\.)?google\.[a-z.]+)$/,
  yandex: /^(www\.)?yandex\.(uz|ru|com|kz)$/,
};

/** Profile links from the environment; only https links on the channel's own hosts. */
export function channelLinks(env: Record<string, string | undefined>): { channel: Channel; url: string }[] {
  const out: { channel: Channel; url: string }[] = [];
  for (const channel of CHANNELS) {
    const raw = env[CHANNEL_ENV[channel]]?.trim();
    if (!raw) continue;
    try {
      const u = new URL(raw);
      if (u.protocol === "https:" && HOSTS[channel].test(u.hostname.toLowerCase()) && !u.username && !u.password) out.push({ channel, url: u.toString() });
    } catch {
      // not a URL: left out
    }
  }
  return out;
}

// --------------------------------------------------------------- robots

/**
 * The public site lets search engines in (but not the API, the QR and kiosk
 * redirects or the sticker pages); admin, the cabinet and screens keep them out.
 */
export function robotsTxt(area: Area, siteOrigin: string): string {
  if (area !== "site") return "User-agent: *\nDisallow: /\n";
  // The printed QR links are /q/<code> without a language (they redirect), plus each language's own.
  const lines = ["User-agent: *", "Allow: /", "Disallow: /api/", "Disallow: /q/", "Disallow: /k/", "Disallow: /qr/"];
  for (const l of LOCALES) lines.push(`Disallow: /${l}/q/`, `Disallow: /${l}/k/`, `Disallow: /${l}/qr/`);
  lines.push("", `Sitemap: ${siteOrigin}/sitemap.xml`, "");
  return lines.join("\n");
}

// -------------------------------------------------------------- sitemap

/** hreflang for each locale (cy is our URL segment; its tag is uz-Cyrl). */
export function alternates(path: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of LOCALES) out[HTML_LANG[l]] = `/${l}${path}`;
  out["x-default"] = `/uz${path}`;
  return out;
}

export type SitemapPage = { path: string; lastModified?: Date | null; priority?: number };

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** One <url> per page and locale, each with its language alternates. */
export function sitemapXml(origin: string, pages: readonly SitemapPage[]): string {
  const out = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'];
  for (const p of pages) {
    for (const l of LOCALES) {
      out.push("  <url>", `    <loc>${xml(`${origin}/${l}${p.path}`)}</loc>`);
      for (const [lang, href] of Object.entries(alternates(p.path))) {
        out.push(`    <xhtml:link rel="alternate" hreflang="${lang}" href="${xml(origin + href)}"/>`);
      }
      if (p.lastModified) out.push(`    <lastmod>${p.lastModified.toISOString()}</lastmod>`);
      if (p.priority !== undefined) out.push(`    <priority>${p.priority.toFixed(1)}</priority>`);
      out.push("  </url>");
    }
  }
  out.push("</urlset>", "");
  return out.join("\n");
}

// -------------------------------------------------------------- JSON-LD

/** JSON for a <script type="application/ld+json">: "<" escaped so text can never close the tag. */
export function jsonLd(data: unknown): string {
  // U+2028/U+2029 are valid in JSON but end a line in old JavaScript parsers.
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`);
}

export const MALL_NAME = "POYTAXT";

/** The mall itself (schema.org ShoppingCenter), with its channels as sameAs. */
export function mallJsonLd(origin: string, locale: Locale, sameAs: readonly string[]) {
  return {
    "@context": "https://schema.org",
    "@type": "ShoppingCenter",
    name: MALL_NAME,
    url: `${origin}/${locale}`,
    ...(sameAs.length ? { sameAs } : {}),
  };
}

/** One store (schema.org Store) inside the mall; only what the store card shows. */
export function storeJsonLd(
  origin: string,
  locale: Locale,
  s: { slug: string; name: string; description: string; phone: string | null; hours: { open: string; close: string } | null; logoUrl: string | null },
) {
  return {
    "@context": "https://schema.org",
    "@type": "Store",
    name: s.name,
    url: `${origin}/${locale}/stores/${s.slug}`,
    ...(s.description ? { description: s.description.slice(0, 500) } : {}),
    ...(s.phone ? { telephone: s.phone } : {}),
    ...(s.logoUrl ? { logo: s.logoUrl.startsWith("http") ? s.logoUrl : `${origin}${s.logoUrl}` } : {}),
    ...(s.hours ? { openingHours: `Mo-Su ${s.hours.open}-${s.hours.close}` } : {}),
    containedInPlace: { "@type": "ShoppingCenter", name: MALL_NAME, url: `${origin}/${locale}` },
  };
}

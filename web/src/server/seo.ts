import "server-only";
// Data for sitemap.xml and the host check of robots.txt (Stage 7 C; F28).
import { knownHosts, requestHost, resolveArea, screenOrigin, siteOrigin, type Area } from "@/lib/routing";
import type { SitemapPage } from "@/lib/seo";
import { withPublicDb } from "./db";
import { listLivePromotions } from "./promotions";

const KNOWN_HOSTS = knownHosts([
  process.env.SITE_ORIGIN,
  process.env.ADMIN_ORIGIN,
  process.env.CABINET_ORIGIN,
  screenOrigin(process.env.SCREEN_ORIGIN, process.env.ADMIN_ORIGIN),
]);

/** Which area a request to a file route (robots.txt, sitemap.xml) is for; the proxy skips those. */
export function areaOf(headers: Headers): Area {
  return resolveArea(requestHost(headers, KNOWN_HOSTS));
}

export const publicOrigin = () => siteOrigin(process.env.SITE_ORIGIN, process.env.ADMIN_ORIGIN);

/** Every public page worth indexing: fixed pages, published stores, live promotions. */
export async function sitemapPages(): Promise<SitemapPage[]> {
  const [stores, promos] = await Promise.all([
    withPublicDb((tx) => tx.store.findMany({ where: { status: "published" }, select: { slug: true, updatedAt: true }, orderBy: { slug: "asc" } })),
    listLivePromotions({ limit: 500 }),
  ]);
  return [
    { path: "", priority: 1 },
    { path: "/stores", priority: 0.9 },
    { path: "/map", priority: 0.8 },
    { path: "/promotions", priority: 0.8 },
    ...stores.map((s) => ({ path: `/stores/${s.slug}`, lastModified: s.updatedAt, priority: 0.7 })),
    ...promos.map((p) => ({ path: `/promotions/${p.id}`, priority: 0.6 })),
  ];
}

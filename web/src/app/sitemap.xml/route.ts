// sitemap.xml of the public site (Stage 7 C; F28): home, directory, map,
// promotions, every published store and live promotion, in three languages.
// Other hosts have no sitemap.
import { connection } from "next/server";
import { sitemapXml } from "@/lib/seo";
import { areaOf, publicOrigin, sitemapPages } from "@/server/seo";

export async function GET(request: Request): Promise<Response> {
  await connection();
  if (areaOf(request.headers) !== "site") return new Response("Not found", { status: 404 });
  return new Response(sitemapXml(publicOrigin(), await sitemapPages()), {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}

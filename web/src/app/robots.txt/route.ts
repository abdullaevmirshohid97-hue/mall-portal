// robots.txt per host (Stage 7 C; F28): the site is open to search engines,
// admin, the cabinet and screens are not. The proxy skips paths with a dot,
// so this route answers on every host and checks the host itself.
import { connection } from "next/server";
import { robotsTxt } from "@/lib/seo";
import { areaOf, publicOrigin } from "@/server/seo";

export async function GET(request: Request): Promise<Response> {
  await connection();
  return new Response(robotsTxt(areaOf(request.headers), publicOrigin()), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}

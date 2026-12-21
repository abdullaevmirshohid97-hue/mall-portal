// A return photo (Stage 12; F24) for the people who may see it: the customer
// who sent it (site), the store it was sent to (cabinet) or the mall (admin).
// The area comes from the host, the viewer from that area's session, and the
// database row-level rules decide; the file name is read from the row, never
// from the URL. Never cached by shared caches.
import { canReview } from "@/lib/permissions";
import { knownHosts, requestHost, resolveArea } from "@/lib/routing";
import { getStaffSession } from "@/server/auth";
import { getCustomer } from "@/server/customer-auth";
import { openReturnPhoto } from "@/server/media";
import { returnPhotoFor } from "@/server/returns";
import { getTenant } from "@/server/tenant";

const KNOWN = knownHosts([process.env.SITE_ORIGIN, process.env.ADMIN_ORIGIN, process.env.CABINET_ORIGIN, process.env.SCREEN_ORIGIN]);
const nope = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request, ctx: RouteContext<"/api/returns/[id]/photo">) {
  const { id } = await ctx.params;
  const area = resolveArea(requestHost(request.headers, KNOWN));
  let photoId: string | null = null;
  if (area === "site") {
    const c = await getCustomer();
    if (c) photoId = await returnPhotoFor({ customerId: c.id }, id);
  } else if (area === "cabinet") {
    const t = await getTenant();
    if (t?.store) photoId = await returnPhotoFor({ storeId: t.store.id, userId: t.session.userId }, id);
  } else if (area === "admin") {
    const s = await getStaffSession("admin");
    if (s && canReview(s.access)) photoId = await returnPhotoFor({ mall: true, userId: s.userId }, id);
  }
  if (!photoId) return nope();
  const file = await openReturnPhoto(photoId);
  if (!file) return nope();
  return new Response(file.stream, {
    headers: { "Content-Type": "image/webp", "Content-Length": String(file.size), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}

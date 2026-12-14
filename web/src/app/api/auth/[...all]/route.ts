import { isStaffArea } from "@/lib/areas";
import { resolveArea } from "@/lib/routing";
import { getAuth } from "@/server/auth";

// One URL (/api/auth/*) on every host; the Host header picks the area's auth.
// The public site has no staff sign-in (customers come in R2), so it gets 404.
async function handle(request: Request): Promise<Response> {
  const area = resolveArea(request.headers.get("host"));
  if (!isStaffArea(area)) return new Response("Not found", { status: 404 });
  return getAuth(area).handler(request);
}

export { handle as GET, handle as POST };

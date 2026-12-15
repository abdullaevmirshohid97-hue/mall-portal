// Store logo upload for the admin panel: POST the raw file bytes, DELETE to remove.
// Same guards and order as the cabinet photo upload: same-origin (ADMIN_ORIGIN)
// -> admin session with 2FA -> rate limit -> capped read. The catalog service
// checks the role (content manager or superadmin) and audits the change.
import { MAX_LOGO_BYTES } from "@/lib/images";
import { getStaffSession } from "@/server/auth";
import { removeStoreLogo, setStoreLogo, type ActionResult } from "@/server/catalog";
import { takeToken } from "@/server/rate-limit";
import { noStoreJson as json, readCapped, sameOrigin } from "@/server/upload";

/** Logo changes per staff member: plenty for onboarding a mall, not for a flood. */
const LOGO_CHANGES_PER_10_MIN = 60;

async function guard(request: Request) {
  if (!sameOrigin(request, process.env.ADMIN_ORIGIN)) return { error: json(403, { ok: false, error: "forbidden" }) };
  const session = await getStaffSession("admin");
  if (!session) return { error: json(401, { ok: false, error: "unauthorized" }) };
  if (!takeToken(`logo:${session.userId}`, LOGO_CHANGES_PER_10_MIN, 10 * 60_000)) {
    return { error: json(429, { ok: false, error: "tooMany" }, { "Retry-After": "60" }) };
  }
  return { actor: { userId: session.userId, access: session.access } };
}

function answer(result: ActionResult) {
  if (result.ok) return json(200, { ok: true });
  const error = Object.values(result.errors)[0] ?? "unknown";
  const status = error === "notFound" ? 404 : error === "forbidden" ? 403 : error === "imageBusy" ? 503 : 422;
  return json(status, { ok: false, error });
}

export async function POST(request: Request, ctx: RouteContext<"/api/admin/stores/[id]/logo">) {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_LOGO_BYTES) return json(413, { ok: false, error: "imageTooBig" });
  const g = await guard(request);
  if (g.error) return g.error;
  const body = await readCapped(request, MAX_LOGO_BYTES);
  if (!body) return json(413, { ok: false, error: "imageTooBig" });
  const { id } = await ctx.params;
  return answer(await setStoreLogo(g.actor, id, body));
}

export async function DELETE(request: Request, ctx: RouteContext<"/api/admin/stores/[id]/logo">) {
  const g = await guard(request);
  if (g.error) return g.error;
  const { id } = await ctx.params;
  return answer(await removeStoreLogo(g.actor, id));
}

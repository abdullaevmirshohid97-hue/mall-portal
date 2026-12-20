import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  internalPath,
  knownHosts,
  localeFromPath,
  pickLocale,
  requestHost,
  resolveArea,
  screenOrigin,
} from "@/lib/routing";
import { isStaffArea, needsLogin, sessionCookieName } from "@/lib/areas";

// Routes every page request to its area by Host (F32):
//   [domain]          -> /[locale]/site/...
//   admin.[domain]    -> /[locale]/admin/...
//   kabinet.[domain]  -> /[locale]/cabinet/...
// Staff hosts without a session cookie go to /{locale}/login (optimistic check only).
// Real authorization is NOT done here; every page and action checks the session on the server.
// Hosts an X-Forwarded-Host may name (our three origins).
const KNOWN_HOSTS = knownHosts([
  process.env.SITE_ORIGIN,
  process.env.ADMIN_ORIGIN,
  process.env.CABINET_ORIGIN,
  screenOrigin(process.env.SCREEN_ORIGIN, process.env.ADMIN_ORIGIN),
]);

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const locale = localeFromPath(pathname);
  if (!locale) {
    const url = request.nextUrl.clone();
    const picked = pickLocale(request.headers.get("accept-language"));
    url.pathname = `/${picked}${pathname === "/" ? "" : pathname}`;
    return NextResponse.redirect(url);
  }

  const area = resolveArea(requestHost(request.headers, KNOWN_HOSTS));
  const hasSession = isStaffArea(area) && request.cookies.has(sessionCookieName(area));
  if (needsLogin(area, pathname, hasSession)) {
    const login = request.nextUrl.clone();
    login.pathname = `/${locale}/login`;
    login.search = "";
    return NextResponse.redirect(login);
  }

  const url = request.nextUrl.clone();
  url.pathname = internalPath(area, pathname);
  url.search = search;
  return NextResponse.rewrite(url);
}

export const config = {
  // Skip API routes, /health, Next.js internals and files with an extension (favicon.ico, images).
  matcher: ["/((?!api|health$|_next/static|_next/image|.*\\..*).*)"],
};

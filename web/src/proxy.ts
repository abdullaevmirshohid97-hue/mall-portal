import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  internalPath,
  localeFromPath,
  pickLocale,
  resolveArea,
} from "@/lib/routing";

// Routes every page request to its area by Host (F32):
//   [domain]          -> /[locale]/site/...
//   admin.[domain]    -> /[locale]/admin/...
//   kabinet.[domain]  -> /[locale]/cabinet/...
// Authorization is NOT done here; it is checked again on the server for every action.
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const locale = localeFromPath(pathname);
  if (!locale) {
    const url = request.nextUrl.clone();
    const picked = pickLocale(request.headers.get("accept-language"));
    url.pathname = `/${picked}${pathname === "/" ? "" : pathname}`;
    return NextResponse.redirect(url);
  }

  const area = resolveArea(request.headers.get("host"));
  const url = request.nextUrl.clone();
  url.pathname = internalPath(area, pathname);
  url.search = search;
  return NextResponse.rewrite(url);
}

export const config = {
  // Skip API routes, Next.js internals and files with an extension (favicon.ico, images).
  matcher: ["/((?!api|_next/static|_next/image|.*\\..*).*)"],
};

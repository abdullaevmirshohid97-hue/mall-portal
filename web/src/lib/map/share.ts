// "Take it to your phone" (F35, pulled into Stage 3): the link a kiosk or desktop
// map shows as a QR code. Scanning it opens the same route on the phone's
// browser: /map?store=<slug>&from=<start zone> starts routing on load.

/** Absolute link to the public map with the route from `fromZoneId` to the store. */
export function phoneRouteUrl(opts: {
  origin: string;
  locale: string;
  storeSlug: string;
  fromZoneId: string;
  onlyLift?: boolean;
}): string {
  const u = new URL(`/${opts.locale}/map`, opts.origin);
  u.searchParams.set("store", opts.storeSlug);
  u.searchParams.set("from", opts.fromZoneId);
  if (opts.onlyLift) u.searchParams.set("lift", "1");
  return u.toString();
}

/**
 * The same route through a kiosk's counting link (Stage 5 D):
 * /<locale>/k/<screen>/<store>?from=…[&lift=1] counts the scan, then opens the map.
 */
export function kioskRouteUrl(opts: { origin: string; locale: string; screenId: string; storeSlug: string; fromZoneId: string; onlyLift?: boolean }): string {
  const u = new URL(`/${opts.locale}/k/${opts.screenId}/${opts.storeSlug}`, opts.origin);
  u.searchParams.set("from", opts.fromZoneId);
  if (opts.onlyLift) u.searchParams.set("lift", "1");
  return u.toString();
}

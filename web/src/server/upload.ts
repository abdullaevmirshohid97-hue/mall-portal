import "server-only";
// Shared guards for raw-body upload routes (product photos, store logos).
// Order in every route: same-origin -> session -> rate limit -> capped read,
// so nobody can make the server buffer a large body before we know who they are.

export const noStoreJson = (status: number, body: unknown, extra: HeadersInit = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...extra } });

/**
 * Browsers always send Origin on POST/DELETE; it must be the panel's own origin.
 * Session cookies are SameSite=strict as well, so this is the second lock.
 */
export function sameOrigin(request: Request, expected: string | undefined): boolean {
  const origin = request.headers.get("origin");
  return Boolean(origin) && Boolean(expected) && origin === expected;
}

/** Reads at most `max` bytes; null if the body is larger (stops reading at once). */
export async function readCapped(request: Request, max: number): Promise<Buffer | null> {
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

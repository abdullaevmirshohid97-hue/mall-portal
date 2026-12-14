import { createAuthClient } from "better-auth/react";
import { twoFactorClient } from "better-auth/client/plugins";

// Browser-side client. It talks to /api/auth on the current host, so the admin
// page reaches admin auth and the cabinet page reaches cabinet auth.
// Created lazily: it needs window.location, which does not exist during SSR.
function create() {
  return createAuthClient({ baseURL: window.location.origin, plugins: [twoFactorClient()] });
}

let client: ReturnType<typeof create> | undefined;
export function authClient() {
  client ??= create();
  return client;
}

/** Map a Better Auth error status to a message key in messages/*.json "auth". */
export function errorKey(status: number | undefined, fallback: "invalid" | "badCode"): string {
  if (status === 429) return "tooMany";
  if (status === 401 || status === 403 || status === 400) return fallback;
  return "failed";
}

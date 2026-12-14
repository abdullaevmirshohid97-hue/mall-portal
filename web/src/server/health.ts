// GET /health: the deploy checks it after every release (AGENTS.md, Phase 5).
// Pure function so the status logic can be unit-tested without a database.
import pkg from "../../package.json";

export const APP_VERSION: string = pkg.version;

export type Health = { status: "ok" | "degraded"; version: string; db: "ok" | "down" };

/** 200 only when the database answers; a load balancer then stops sending traffic. */
export async function checkHealth(pingDb: () => Promise<void>): Promise<{ code: number; body: Health }> {
  try {
    await pingDb();
    return { code: 200, body: { status: "ok", version: APP_VERSION, db: "ok" } };
  } catch {
    // No error text in the body: it could leak connection details.
    return { code: 503, body: { status: "degraded", version: APP_VERSION, db: "down" } };
  }
}

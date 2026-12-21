import "server-only";
import { io } from "next/cache";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { toPgUuid, toPgUuidArray, type DbContext } from "./db-context";

export type { DbContext } from "./db-context";

// Connects as db_app (DATABASE_URL): not the owner, RLS applies (ARCHITECTURE 5.0).
function createClient() {
  // The running site must never hold the schema owner's password: if a web
  // container gets it by mistake (a wrong env file), fail every database call (and so /health).
  if (process.env.POYTAXT_CONTAINER === "web" && process.env.MIGRATION_DATABASE_URL) {
    throw new Error("MIGRATION_DATABASE_URL must not be set in the web container (put it in tools.env)");
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
/**
 * Raw client for tables WITHOUT RLS (Better Auth: users, sessions, accounts, ...).
 * Store data must go through withDbContext so RLS sees who is asking.
 */
export const prisma = globalForPrisma.prisma ?? createClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

/**
 * Run database work with the caller's identity attached, so RLS policies see it.
 * The settings are local to this transaction (set_config(..., true)) and vanish after it.
 * Always derive ctx from the server-side session, never from request input.
 */
export async function withDbContext<T>(ctx: DbContext, work: (tx: Tx) => Promise<T>): Promise<T> {
  // Prisma names each transaction with crypto.randomUUID(). With Cache Components
  // that random value must not end up in a prerendered shell: io() marks this as
  // request-time work (it resolves at once during a request, in tests and scripts).
  await io();
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT set_config('app.user_id', ${ctx.userId ?? ""}, true),
             set_config('app.store_ids', ${toPgUuidArray(ctx.storeIds)}, true),
             set_config('app.is_mall_staff', ${ctx.isMallStaff ? "true" : "false"}, true),
             set_config('app.screen_id', ${ctx.screenId ? toPgUuid(ctx.screenId) : ""}, true),
             set_config('app.customer_id', ${ctx.customerId ? toPgUuid(ctx.customerId) : ""}, true)`;
    return work(tx);
  });
}

/** A paired screen device: sees its own screen row (and, from Stage 5 B, its playlist). */
export function withScreenDb<T>(screenId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
  return withDbContext({ userId: null, storeIds: [], isMallStaff: false, screenId }, work);
}

/** Public, anonymous reads (site visitors): no context, so only published rows are visible. */
export function withPublicDb<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  return withDbContext({ userId: null, storeIds: [], isMallStaff: false }, work);
}

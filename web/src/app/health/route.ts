import { connection } from "next/server";
import { prisma } from "@/server/db";
import { checkHealth } from "@/server/health";

// Works on every host (site, admin, kabinet); the proxy skips /health.
export async function GET() {
  await connection(); // always answer at request time, never a build-time snapshot
  const { code, body } = await checkHealth(async () => {
    await prisma.$queryRaw`SELECT 1`;
  });
  return Response.json(body, { status: code, headers: { "cache-control": "no-store" } });
}

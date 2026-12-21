// Payment clean-up, run every few minutes by the host's timer (docs/DEPLOY.md):
//   npm run payments:reconcile
// Asks ATMOS about pending card payments and closes expired unpaid ones.
// Uses the runtime role (DATABASE_URL), like the web app; prints counts only.
import "dotenv/config";
import { prisma } from "../src/server/db";
import { reconcilePayments } from "../src/server/payments";

try {
  const r = await reconcilePayments();
  console.log(JSON.stringify({ at: new Date().toISOString(), ...r }));
  process.exitCode = r.atmosFailed > 0 ? 2 : 0;
} catch (e) {
  console.error("payments reconcile failed:", e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}

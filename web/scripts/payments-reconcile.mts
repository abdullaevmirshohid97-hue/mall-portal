// Payment clean-up, run every few minutes by the host's timer (docs/DEPLOY.md):
//   npm run payments:reconcile
// Asks ATMOS about pending card payments, closes expired unpaid payments, and
// cancels orders nobody paid (15 min) or collected (72 h), freeing their stock,
// sends due fiscal receipts to Click and approved promo SMS (daytime only).
// Uses the runtime role (DATABASE_URL), like the web app; prints counts only.
import "dotenv/config";
import { pruneCustomerAuth } from "../src/server/customer-auth";
import { prisma } from "../src/server/db";
import { runCampaignSms } from "../src/server/campaigns";
import { runFiscal } from "../src/server/fiscal";
import { expireOrders } from "../src/server/orders";
import { reconcilePayments } from "../src/server/payments";

try {
  const r = await reconcilePayments();
  // After the payment checks: an order paid a moment ago is not cancelled.
  const ordersExpired = await expireOrders();
  // Stage 11: Click receipts that are due (sent once, retried with growing waits).
  const fiscal = await runFiscal();
  // 1.4.0: approved promo messages (F33), last, so a slow SMS provider delays nothing above.
  const campaigns = await runCampaignSms();
  const pruned = await pruneCustomerAuth();
  console.log(JSON.stringify({ at: new Date().toISOString(), ...r, ordersExpired, fiscal, campaigns, pruned }));
  process.exitCode = r.atmosFailed > 0 ? 2 : 0;
} catch (e) {
  console.error("payments reconcile failed:", e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}

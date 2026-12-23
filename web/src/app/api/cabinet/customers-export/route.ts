// The store's own customers as CSV (Stage 14; F33, S30). Only when the mall
// allows exports for this store (canExportCustomers); the count goes to the
// audit log. A store never gets customers of other stores (store_customers()).
import { fileSlug, toCsv } from "@/lib/csv";
import { tashkentDay, tashkentTime } from "@/lib/reports";
import { takeToken } from "@/server/rate-limit";
import { reportActor, storeCustomersExport } from "@/server/reports";
import { getTenant } from "@/server/tenant";
import { csvResponse, notAllowed } from "@/server/csv-response";

const HEAD = ["Ism", "Telefon", "Buyurtmalar", "Xaridlar", "Jami", "Oxirgi xarid", "Qaytarishlar", "Qaytarilgan", "Sharhlar", "O'rtacha baho"];

export async function GET(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return notAllowed(403);
  const t = await getTenant();
  const a = t ? reportActor(t) : null;
  if (!a?.enabled || !a.canExport) return notAllowed(404);
  if (!takeToken(`customers-export:${a.storeId}`, 5, 3_600_000)) return notAllowed(429);
  const rows = (await storeCustomersExport(a)) ?? [];
  const body = toCsv([
    HEAD,
    ...rows.map((c) => [c.name, c.phone, c.orders, c.purchases, c.totalUzs, c.lastAt ? tashkentTime(c.lastAt) : null, c.returns, c.refundedUzs, c.reviews, c.avgRating]),
  ]);
  return csvResponse(body, `mijozlar-${fileSlug(a.storeName)}-${tashkentDay(new Date())}.csv`);
}

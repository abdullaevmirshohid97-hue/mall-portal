// The store's sales journal as CSV for Excel (Stage 14; F26).
// Who: the cabinet session's store, only with "Sotuvlar" switched on by the
// mall (canViewSales). Every download is written to the audit log.
import { fileSlug, toCsv } from "@/lib/csv";
import { parseChannel, parsePeriod, tashkentTime } from "@/lib/reports";
import { takeToken } from "@/server/rate-limit";
import { reportActor, salesJournalExport } from "@/server/reports";
import { getTenant } from "@/server/tenant";
import { csvResponse, notAllowed } from "@/server/csv-response";

const HEAD = ["Sana", "Chek", "Kanal", "Buyurtma", "Tovarlar", "Dona", "Summa", "Chegirma", "Jami", "To'lov usuli", "Promokod", "Sotuvchi", "Qaytarilgan"];

export async function GET(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return notAllowed(403);
  const t = await getTenant();
  const a = t ? reportActor(t) : null;
  if (!a?.enabled) return notAllowed(404);
  if (!takeToken(`sales-export:${a.storeId}`, 10, 600_000)) return notAllowed(429);
  const url = new URL(request.url);
  const p = parsePeriod(url.searchParams.get("from"), url.searchParams.get("to"));
  const rows = (await salesJournalExport(a, p, parseChannel(url.searchParams.get("channel")))) ?? [];
  const body = toCsv([
    HEAD,
    ...rows.map((r) => [
      tashkentTime(r.createdAt),
      r.seq,
      r.channel === "till" ? "kassa" : "sayt",
      r.orderNumber,
      r.items.map((i) => `${i.title}${i.variantLabel ? ` (${i.variantLabel})` : ""} x${i.qty}`).join("; "),
      r.pieces,
      r.subtotalUzs,
      r.discountUzs,
      r.totalUzs,
      r.paymentMethod,
      r.promoCode,
      r.staffName,
      r.refundedUzs,
    ]),
  ]);
  return csvResponse(body, `savdo-${fileSlug(a.storeName)}-${p.from}-${p.to}.csv`);
}

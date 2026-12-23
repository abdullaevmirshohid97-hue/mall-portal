// A month's pay report as an Excel file (1.2.0; F42). Who: the cabinet session's
// own store, with the till switched on. Every download is audited: salaries.
import { fileSlug } from "@/lib/csv";
import { pickText } from "@/lib/catalog";
import { currentMonth, monthRange } from "@/lib/till";
import { toXlsx } from "@/lib/xlsx";
import { notAllowed, xlsxResponse } from "@/server/csv-response";
import { takeToken } from "@/server/rate-limit";
import { getTenant } from "@/server/tenant";
import { payrollExport, tillActor } from "@/server/till";

const HEAD = ["Xodim", "Sotuvlar soni", "Sotuv, so'm", "Qaytarilgan, so'm", "Sof sotuv, so'm", "Oklad, so'm", "KPI, so'm", "Bonus, so'm", "Jami oylik, so'm"];

export async function GET(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return notAllowed(403);
  const t = await getTenant();
  const a = t ? tillActor(t) : null;
  if (!t?.store || !a?.enabled) return notAllowed(404);
  if (!takeToken(`payroll-export:${a.storeId}`, 10, 600_000)) return notAllowed(429);
  const raw = new URL(request.url).searchParams.get("m") ?? "";
  const month = monthRange(raw) ? raw : currentMonth();
  const rows = (await payrollExport(a, month)) ?? [];
  const lines = rows.map((r) => [r.name, r.salesCount, r.salesUzs, r.returnsUzs, r.netUzs, r.pay.baseUzs, r.pay.kpiUzs, r.pay.bonusUzs, r.pay.totalUzs]);
  const total = ["Jami", ...HEAD.slice(1).map((_, i) => lines.reduce((s, l) => s + Number(l[i + 1]), 0))];
  return xlsxResponse(toXlsx(`Oylik ${month}`, [HEAD, ...lines, total]), `oylik-${fileSlug(pickText(t.store.name, "uz"))}-${month}.xlsx`);
}

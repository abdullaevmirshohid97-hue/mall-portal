// Cabinet till and staff screens (Stage 13; PRD F41, F42, F44).
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pickText } from "@/lib/catalog";
import { formatUzs } from "@/lib/products";
import type { Locale } from "@/lib/routing";
import { currentMonth, monthRange } from "@/lib/till";
import * as till from "@/server/till";
import { PageHead } from "@/components/admin/pages";
import { NoStore, requireTenant } from "@/components/cabinet/pages";
import { AddStaffForm, EditStaffForm, PrintButton, RoleForm } from "./StaffForms";
import { TillScreen } from "./TillScreen";

export async function TillBody({ locale }: { locale: Locale }) {
  const tenant = await requireTenant(locale);
  const w = await getTranslations("work");
  const t = await getTranslations("till");
  const a = till.tillActor(tenant);
  if (!a) return <NoStore text={w("noStore")} />;
  if (!a.enabled) return <NoStore text={t("switchedOff")} />;
  const people = await till.tillPeople(a);
  return (
    <section className="mx-auto max-w-6xl px-4 py-6 lg:px-6" data-till-page>
      <PageHead title={t("title")} action={<Link href={`/${locale}/staff`} className="text-sm font-semibold text-sky">{t("staffLink")}</Link>} />
      <TillScreen locale={locale} people={people} />
    </section>
  );
}

const shiftMonth = (m: string, by: number) => {
  const [y, mo] = m.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, mo - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

export async function StaffBody({ locale, month: rawMonth }: { locale: Locale; month: string | undefined }) {
  const tenant = await requireTenant(locale);
  const w = await getTranslations("work");
  const t = await getTranslations("till");
  const a = till.tillActor(tenant);
  if (!a) return <NoStore text={w("noStore")} />;
  const month = rawMonth && monthRange(rawMonth) ? rawMonth : currentMonth();
  const { roles, staff, categories } = await till.staffPage(a);
  const categoryOptions = categories.map((c) => ({ id: c.id, label: pickText(c.name, locale) }));
  const payroll = (await till.payrollReport(a, month)) ?? [];
  const roleLabel = (r: { key: string | null; name: string }) => (r.key && r.name === r.key ? t(`roles.${r.key}`) : r.name);
  const roleOptions = roles.filter((r) => !r.archived).map((r) => ({ id: r.id, label: roleLabel(r) }));
  const sum = (n: number) => `${formatUzs(n)} ${t("sum")}`;
  return (
    <section className="mx-auto max-w-6xl px-4 py-6 lg:px-6" data-staff-page>
      <PageHead title={t("staffTitle")} />
      <p className="mt-1 max-w-3xl text-sm text-ink-2">{t("staffIntro")}</p>

      <h2 className="mt-8 text-lg font-semibold">{t("people")}</h2>
      <div className="mt-3 grid gap-3" data-staff-list>
        {staff.length === 0 && <p className="text-ink-2">{t("noPeople")}</p>}
        {staff.map((s) => (
          <details key={s.id} className="rounded-[10px] border border-line bg-surface p-4" data-staff-row={s.name}>
            <summary className="cursor-pointer text-sm">
              <b>{s.name}</b> · {roleLabel(roles.find((r) => r.id === s.roleId) ?? { key: null, name: "—" })} · {t(`payTypes.${s.payType}`)}
              {!s.active && <span className="ml-2 rounded-full bg-ink/8 px-2 py-0.5 text-xs">{t("inactive")}</span>}
              {s.locked && <span className="ml-2 rounded-full bg-warning-soft px-2 py-0.5 text-xs text-warning">{t("lockedTill")}</span>}
            </summary>
            <div className="mt-3">
              <EditStaffForm roles={roleOptions} categories={categoryOptions} staff={s} active={s.active} />
            </div>
          </details>
        ))}
        <AddStaffForm roles={roleOptions} />
      </div>

      <div className="mt-10 flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">{t("payroll", { month })}</h2>
        <Link href={`/${locale}/staff?m=${shiftMonth(month, -1)}`} className="text-sm font-semibold text-sky">
          ← {shiftMonth(month, -1)}
        </Link>
        <Link href={`/${locale}/staff?m=${shiftMonth(month, 1)}`} className="text-sm font-semibold text-sky">
          {shiftMonth(month, 1)} →
        </Link>
        {a.enabled && payroll.length > 0 && (
          <span className="ml-auto flex gap-2">
            <a href={`/api/cabinet/payroll-export?m=${month}`} className="rounded-full bg-primary px-4 py-1.5 text-sm font-semibold text-on-primary" data-export-pay>
              {t("exportXlsx")}
            </a>
            <PrintButton />
          </span>
        )}
      </div>
      <p className="mt-1 max-w-3xl text-sm text-ink-2">{t("payrollIntro")}</p>
      <div className="mt-3 overflow-x-auto" data-print>
        <p className="mb-3 hidden text-lg font-bold print:block">
          {pickText(tenant.store!.name, locale)} · {t("payroll", { month })}
        </p>
        <table className="w-full min-w-[720px] text-sm print:min-w-0 print:text-xs [&_:is(th,td):first-child]:pl-0 [&_:is(th,td):last-child]:pr-0" data-payroll>
          <thead className="text-left text-ink-2">
            <tr className="border-b border-line">
              <th className="px-3 py-2">{t("fields.name")}</th>
              <th className="px-3 py-2 text-right">{t("col.sales")}</th>
              <th className="px-3 py-2 text-right">{t("col.returns")}</th>
              <th className="px-3 py-2 text-right">{t("col.net")}</th>
              <th className="px-3 py-2 text-right">{t("col.base")}</th>
              <th className="px-3 py-2 text-right">{t("col.kpi")}</th>
              <th className="px-3 py-2 text-right">{t("col.bonus")}</th>
              <th className="px-3 py-2 text-right">{t("col.total")}</th>
            </tr>
          </thead>
          <tbody>
            {payroll.map((r) => (
              <tr key={r.id} className="border-b border-line" data-payroll-row={r.name}>
                <td className="px-3 py-2">
                  {r.name} <span className="text-ink-3">· {t("salesCount", { n: r.salesCount })}</span>
                </td>
                <td className="px-3 py-2 text-right">{sum(r.salesUzs)}</td>
                <td className="px-3 py-2 text-right">{r.returnsUzs ? `−${sum(r.returnsUzs)}` : "—"}</td>
                <td className="px-3 py-2 text-right">{sum(r.netUzs)}</td>
                <td className="px-3 py-2 text-right">{sum(r.pay.baseUzs)}</td>
                <td className="px-3 py-2 text-right">{sum(r.pay.kpiUzs)}</td>
                <td className="px-3 py-2 text-right">{r.pay.planMet ? sum(r.pay.bonusUzs) : "—"}</td>
                <td className="px-3 py-2 text-right font-bold" data-pay-total>
                  {sum(r.pay.totalUzs)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="mt-10 text-lg font-semibold">{t("rolesTitle")}</h2>
      <p className="mt-1 max-w-3xl text-sm text-ink-2">{t("rolesIntro")}</p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {roles
          .filter((r) => !r.archived)
          .map((r) => (
            <RoleForm key={r.id} role={r} />
          ))}
        <RoleForm role={null} />
      </div>
    </section>
  );
}

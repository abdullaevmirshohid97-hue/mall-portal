// Promo code pages (Stage 4 B; PRD F27): the store cabinet (till box, own codes,
// latest uses) and the mall admin (all codes, mall codes, discount given).
import { getTranslations } from "next-intl/server";
import { pickText, type LocalizedText } from "@/lib/catalog";
import { canPromotions } from "@/lib/permissions";
import { formatDiscount, type CodeState } from "@/lib/promo-codes";
import { lastDay, tashkentDay } from "@/lib/promotions";
import { HTML_LANG, type Locale } from "@/lib/routing";
import * as codes from "@/server/promo-codes";
import { setCodeActiveAction, setStoreCodeActiveAction } from "@/server/promo-code-actions";
import { NoStore, requireTenant } from "@/components/cabinet/pages";
import { PageHead, session } from "@/components/admin/pages";
import { CodeToggle, PromoCodeForm, TillBox } from "./PromoCodeForms";

const STATE_TONE: Record<CodeState, string> = {
  active: "bg-success-soft text-success",
  scheduled: "bg-lapis-soft text-lapis",
  ended: "bg-ink/8 text-ink-3",
  used: "bg-warning-soft text-warning",
  off: "bg-ink/8 text-ink-3",
};

const formatUzs = (n: number) => new Intl.NumberFormat("ru-RU").format(n).replace(/ /g, " ");

function days(locale: Locale, startsAt: Date, endsAt: Date) {
  const f = new Intl.DateTimeFormat(HTML_LANG[locale], { day: "numeric", month: "short", timeZone: "Asia/Tashkent" });
  const noon = (d: string) => new Date(`${d}T12:00:00+05:00`);
  return `${f.format(noon(tashkentDay(startsAt)))} – ${f.format(noon(lastDay(endsAt)))}`;
}

async function CodeTable({
  locale,
  rows,
  toggle,
  canToggle,
  withStore,
}: {
  locale: Locale;
  rows: (codes.CodeRecord & { storeName?: unknown | null; discountTotal?: number })[];
  toggle: typeof setStoreCodeActiveAction;
  canToggle: boolean;
  withStore?: boolean;
}) {
  const t = await getTranslations("promoCodes");
  return (
    <div className="mt-4 overflow-x-auto rounded-[10px] border border-line bg-surface">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-subtle text-left text-xs tracking-wide text-ink-3 uppercase">
          <tr>
            <th className="px-4 py-2.5">{t("col.code")}</th>
            {withStore && <th className="px-4 py-2.5">{t("col.store")}</th>}
            <th className="px-4 py-2.5">{t("col.discount")}</th>
            <th className="px-4 py-2.5">{t("col.days")}</th>
            <th className="px-4 py-2.5">{t("col.uses")}</th>
            {withStore && <th className="px-4 py-2.5">{t("col.given")}</th>}
            <th className="px-4 py-2.5">{t("col.state")}</th>
            <th className="px-4 py-2.5" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-line" data-code={r.code}>
              <td className="px-4 py-2.5 font-mono font-bold">{r.code}</td>
              {withStore && <td className="px-4 py-2.5">{r.storeName ? pickText(r.storeName as LocalizedText, locale) : t("mall")}</td>}
              <td className="px-4 py-2.5 tabular-nums">{formatDiscount(r.kind, r.value)}</td>
              <td className="px-4 py-2.5 whitespace-nowrap tabular-nums">{days(locale, r.startsAt, r.endsAt)}</td>
              <td className="px-4 py-2.5 tabular-nums">{r.maxUses === null ? r.uses : `${r.uses} / ${r.maxUses}`}</td>
              {withStore && <td className="px-4 py-2.5 tabular-nums">{formatUzs(r.discountTotal ?? 0)}</td>}
              <td className="px-4 py-2.5">
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATE_TONE[r.state]}`}>{t(`state.${r.state}`)}</span>
              </td>
              <td className="px-4 py-2.5 text-right">{canToggle && <CodeToggle id={r.id} active={r.active} toggle={toggle} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export async function CabinetCodesBody({ locale }: { locale: Locale }) {
  const tenant = await requireTenant(locale);
  const w = await getTranslations("work");
  const t = await getTranslations("promoCodes");
  const a = codes.codeActor(tenant);
  if (!a) return <NoStore text={w("noStore")} />;
  if (!a.canPromoCode) return <NoStore text={t("switchedOff")} />;
  const [list, uses, promos] = await Promise.all([codes.listStoreCodes(a), codes.listStoreRedemptions(a, 20), codes.listCodePromotionOptions(a)]);
  const time = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tashkent" });
  return (
    <section className="mx-auto max-w-6xl px-4 py-6 lg:px-6">
      <PageHead title={t("title")} />
      <p className="mt-1 max-w-2xl text-sm text-ink-2">{t("intro")}</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1fr]">
        <TillBox />
        <div className="rounded-[12px] border border-line bg-surface p-5">
          <h2 className="mb-3 text-lg font-bold">{t("new")}</h2>
          <PromoCodeForm area="cabinet" today={tashkentDay(new Date())} promotions={promos.map((p) => ({ id: p.id, title: pickText(p.title as LocalizedText, locale) }))} />
        </div>
      </div>
      <h2 className="mt-10 text-lg font-bold">{t("list")}</h2>
      {list.length === 0 ? <p className="mt-3 rounded-[10px] border border-line bg-surface p-6 text-ink-2">{t("empty")}</p> : <CodeTable locale={locale} rows={list} toggle={setStoreCodeActiveAction} canToggle />}
      <h2 className="mt-10 text-lg font-bold">{t("uses")}</h2>
      {uses.length === 0 ? (
        <p className="mt-3 rounded-[10px] border border-line bg-surface p-6 text-ink-2">{t("noUses")}</p>
      ) : (
        <ul className="mt-3 divide-y divide-line rounded-[10px] border border-line bg-surface text-sm">
          {uses.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
              <span className="font-mono font-bold">{u.code}</span>
              <span className="tabular-nums text-ink-2">
                {u.orderUzs ? `${formatUzs(u.orderUzs)} → −${formatUzs(u.discountUzs ?? 0)} so'm` : "—"}
              </span>
              <span className="text-xs text-ink-3 tabular-nums">{time.format(u.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export async function AdminCodesBody({ locale }: { locale: Locale }) {
  const { actor, access } = await session(locale);
  const t = await getTranslations("promoCodes");
  const c = await getTranslations("catalog");
  const list = await codes.listAllCodes(actor);
  if (!list) return <p className="mx-auto max-w-6xl px-6 py-10">{c("errors.forbidden")}</p>;
  const canEdit = canPromotions(access, "edit");
  const promos = canEdit ? await codes.listMallPromotionOptions(actor) : [];
  const given = list.reduce((s, r) => s + r.discountTotal, 0);
  const used = list.reduce((s, r) => s + r.uses, 0);
  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <PageHead title={t("adminTitle")} action={<span className="text-sm text-ink-2 tabular-nums">{t("summary", { used, sum: formatUzs(given) })}</span>} />
      <p className="mt-2 max-w-3xl text-sm text-ink-2">{t("adminIntro")}</p>
      {canEdit && (
        <div className="mt-6 rounded-[12px] border border-line bg-surface p-5">
          <h2 className="mb-3 text-lg font-bold">{t("newMall")}</h2>
          <PromoCodeForm area="admin" today={tashkentDay(new Date())} promotions={promos.map((p) => ({ id: p.id, title: pickText(p.title as LocalizedText, locale) }))} />
        </div>
      )}
      {list.length === 0 ? (
        <p className="mt-6 rounded-[10px] border border-line bg-surface p-6 text-ink-2">{t("empty")}</p>
      ) : (
        <CodeTable locale={locale} rows={list} toggle={setCodeActiveAction} canToggle={canEdit} withStore />
      )}
    </section>
  );
}

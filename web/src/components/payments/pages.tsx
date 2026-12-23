// Payment connection pages (Stage 8; PRD F22, F31): the store cabinet
// ("To'lovlar": keys per provider, a 4-step guide, test payment, history) and the
// superadmin overview (every store's keys, revoke).
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { pickText, type LocalizedText } from "@/lib/catalog";
import { cardsOf, PROVIDERS, type Provider } from "@/lib/payments";
import { canPayments } from "@/lib/permissions";
import { HTML_LANG, siteOrigin, type Locale } from "@/lib/routing";
import * as pay from "@/server/payments";
import { NoStore, requireTenant } from "@/components/cabinet/pages";
import { PageHead, session } from "@/components/admin/pages";
import { mallFiscalProblems } from "@/server/fiscal";
import { ActivateKeyForm, AddKeyForm, CopyField, FiscalRowActions, RevokeKeyForm, TestPaymentButton } from "./PaymentForms";

const STATUS_TONE: Record<string, string> = {
  pending: "bg-lapis-soft text-lapis",
  active: "bg-success-soft text-success",
  retired: "bg-ink/8 text-ink-3",
  revoked: "bg-coral/10 text-coral-ink",
  created: "bg-ink/8 text-ink-3",
  paid: "bg-success-soft text-success",
  cancelled: "bg-ink/8 text-ink-3",
  refunded: "bg-warning-soft text-warning",
};

const formatUzs = (n: number) => new Intl.NumberFormat("ru-RU").format(n).replace(/ /g, " ");

function Chip({ tone, children }: { tone: string; children: React.ReactNode }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${tone}`}>{children}</span>;
}

function webhookUrl(provider: Provider, storeId: string): string | null {
  if (provider === "atmos") return null; // ATMOS: our server asks ATMOS; nothing to paste.
  return `${siteOrigin(process.env.SITE_ORIGIN, process.env.ADMIN_ORIGIN)}/api/pay/${provider}/${storeId}`;
}

export async function CabinetPaymentsBody({ locale, returned }: { locale: Locale; returned?: string }) {
  const tenant = await requireTenant(locale);
  const w = await getTranslations("work");
  const t = await getTranslations("payments");
  const a = pay.payActor(tenant);
  if (!a) return <NoStore text={w("noStore")} />;
  if (!a.canManage) return <NoStore text={t("switchedOff")} />;
  const [keys, events, payments, back] = await Promise.all([
    pay.listKeys(a),
    pay.listKeyEvents(a),
    pay.listPayments(a),
    returned ? pay.paymentStatusForStore(a, returned) : Promise.resolve(null),
  ]);
  const time = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tashkent" });
  const has2fa = tenant.session.twoFactorEnabled;

  return (
    <section className="mx-auto max-w-6xl px-4 py-6 lg:px-6" data-payments>
      <PageHead title={t("title")} />
      <p className="mt-1 max-w-3xl text-sm text-ink-2">{t("intro")}</p>

      <div className="mt-4 grid gap-3">
        <p className={`rounded-[10px] px-4 py-3 text-sm font-semibold ${a.paymentsEnabled ? "bg-success-soft text-success" : "bg-warning-soft text-warning"}`} data-pay-live={a.paymentsEnabled ? "on" : "off"}>
          {a.paymentsEnabled ? t("liveOn") : t("liveOff")}
        </p>
        {!has2fa && (
          <p role="alert" className="rounded-[10px] bg-coral/10 px-4 py-3 text-sm font-semibold text-coral-ink">
            {t("need2fa")}{" "}
            <Link href={`/${locale}/security`} className="underline">
              {t("to2fa")}
            </Link>
          </p>
        )}
        {back && (
          <p role="status" className={`rounded-[10px] px-4 py-3 text-sm font-semibold ${STATUS_TONE[back.status] ?? ""}`} data-pay-return={back.status}>
            {t(`return.${back.status === "paid" ? "paid" : back.status === "pending" ? "pending" : "failed"}`, { sum: formatUzs(back.amountUzs) })}
          </p>
        )}
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-3">
        {PROVIDERS.map((provider) => {
          const list = keys.filter((k) => k.provider === provider);
          const active = list.find((k) => k.status === "active");
          const pendingKey = list.find((k) => k.status === "pending");
          const shown = pendingKey ?? active;
          const hook = webhookUrl(provider, a.storeId);
          const steps = [
            { key: "key", done: Boolean(shown) },
            ...(hook ? [{ key: "hook", done: Boolean(shown?.testedAt) }] : []),
            { key: "test", done: Boolean(shown?.testedAt) },
            { key: "activate", done: Boolean(active) && !pendingKey },
          ];
          return (
            <article key={provider} className="flex flex-col gap-4 rounded-[12px] border border-line bg-surface p-5" data-pay-provider={provider}>
              <header className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold">{t(`provider.${provider}`)}</h2>
                  <p className="mt-1 flex flex-wrap gap-1">
                    {cardsOf(provider, shown?.publicConfig).map((c) => (
                      <Chip key={c} tone="bg-subtle text-ink-2">
                        {t(`card.${c}`)}
                      </Chip>
                    ))}
                  </p>
                </div>
                {active ? <Chip tone={STATUS_TONE.active}>{t("status.active")} · v{active.version}</Chip> : <Chip tone="bg-ink/8 text-ink-3">{t("notConnected")}</Chip>}
              </header>

              <ol className="grid gap-1.5 text-sm">
                {steps.map((s, i) => (
                  <li key={s.key} className={`flex items-center gap-2 ${s.done ? "text-success" : "text-ink-2"}`}>
                    <span aria-hidden="true" className="inline-grid size-5 place-items-center rounded-full border border-current text-[11px] font-bold">
                      {s.done ? "✓" : i + 1}
                    </span>
                    {t(`step.${s.key}`)}
                  </li>
                ))}
              </ol>

              {hook && <CopyField value={hook} label={t("hookUrl")} />}

              {shown && (
                <div className="grid gap-3 rounded-[10px] bg-subtle p-3 text-sm" data-pay-key={shown.status}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono">
                      v{shown.version} · {shown.fingerprint}
                    </span>
                    <Chip tone={STATUS_TONE[shown.status]}>{t(`status.${shown.status}`)}</Chip>
                  </div>
                  {shown.status === "pending" && (
                    <>
                      <TestPaymentButton provider={provider} locale={locale} />
                      <p className="text-xs text-ink-3">{shown.testedAt ? t("tested", { at: time.format(shown.testedAt) }) : t("notTestedHint")}</p>
                      <ActivateKeyForm id={shown.id} disabled={!shown.testedAt || !has2fa} />
                    </>
                  )}
                  {shown.status === "active" && <TestPaymentButton provider={provider} locale={locale} />}
                  <RevokeKeyForm id={shown.id} />
                </div>
              )}
            </article>
          );
        })}
      </div>

      <div className="mt-8 rounded-[12px] border border-line bg-surface p-5">
        <h2 className="mb-1 text-lg font-bold">{t("newKey")}</h2>
        <p className="mb-4 max-w-3xl text-sm text-ink-2">{t("newKeyHint")}</p>
        <AddKeyForm providers={PROVIDERS} disabled={!has2fa} />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="text-lg font-bold">{t("payments")}</h2>
          {payments.length === 0 ? (
            <p className="mt-3 rounded-[10px] border border-line bg-surface p-6 text-ink-2">{t("noPayments")}</p>
          ) : (
            <ul className="mt-3 divide-y divide-line rounded-[10px] border border-line bg-surface text-sm" data-pay-list>
              {payments.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5" data-pay-status={p.status}>
                  <span>
                    {t(`provider.${p.provider}`)} · {t(`purpose.${p.purpose}`)}
                  </span>
                  <span className="tabular-nums">{formatUzs(p.amountUzs)} {t("sum")}</span>
                  <Chip tone={STATUS_TONE[p.status]}>{t(`pstatus.${p.status}`)}</Chip>
                  <span className="text-xs text-ink-3 tabular-nums">{time.format(p.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h2 className="text-lg font-bold">{t("history")}</h2>
          {events.length === 0 ? (
            <p className="mt-3 rounded-[10px] border border-line bg-surface p-6 text-ink-2">{t("noHistory")}</p>
          ) : (
            <ul className="mt-3 divide-y divide-line rounded-[10px] border border-line bg-surface text-sm" data-pay-events>
              {events.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                  <span>
                    {t(`provider.${e.credential.provider}`)} v{e.credential.version} — {t(`event.${e.event}`)}
                    {e.reason ? <span className="text-ink-3"> ({e.reason})</span> : null}
                  </span>
                  <span className="text-xs text-ink-3 tabular-nums">{time.format(e.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

export async function AdminPaymentsBody({ locale }: { locale: Locale }) {
  const { actor, access } = await session(locale);
  const t = await getTranslations("payments");
  const c = await getTranslations("catalog");
  if (!canPayments(access)) return <p className="mx-auto max-w-6xl px-6 py-10">{c("errors.forbidden")}</p>;
  const keys = (await pay.listAllKeys({ userId: actor.userId, isSuperadmin: true })) ?? [];
  const receipts = (await mallFiscalProblems({ userId: actor.userId, isSuperadmin: true })) ?? [];
  const time = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tashkent" });
  return (
    <section className="mx-auto max-w-6xl px-6 py-10" data-admin-payments>
      <PageHead title={t("adminTitle")} />
      <p className="mt-2 max-w-3xl text-sm text-ink-2">{t("adminIntro")}</p>
      {keys.length === 0 ? (
        <p className="mt-6 rounded-[10px] border border-line bg-surface p-6 text-ink-2">{t("adminEmpty")}</p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-[10px] border border-line bg-surface">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="bg-subtle text-left text-xs tracking-wide text-ink-3 uppercase">
              <tr>
                <th className="px-4 py-2.5">{t("col.store")}</th>
                <th className="px-4 py-2.5">{t("col.provider")}</th>
                <th className="px-4 py-2.5">{t("col.key")}</th>
                <th className="px-4 py-2.5">{t("col.status")}</th>
                <th className="px-4 py-2.5">{t("col.live")}</th>
                <th className="px-4 py-2.5">{t("col.since")}</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => (
                <tr key={k.id} className="border-t border-line align-top">
                  <td className="px-4 py-2.5">
                    <Link href={`/${locale}/stores/${k.store.id}`} className="font-semibold hover:underline">
                      {pickText(k.store.name as LocalizedText, locale)}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5">{t(`provider.${k.provider}`)}</td>
                  <td className="px-4 py-2.5 font-mono">
                    v{k.version} · {k.fingerprint}
                  </td>
                  <td className="px-4 py-2.5">
                    <Chip tone={STATUS_TONE[k.status]}>{t(`status.${k.status}`)}</Chip>
                  </td>
                  <td className="px-4 py-2.5">{k.store.permissions?.paymentsEnabled ? t("live.on") : t("live.off")}</td>
                  <td className="px-4 py-2.5 text-xs text-ink-3 tabular-nums">{time.format(k.activatedAt ?? k.createdAt)}</td>
                  <td className="px-4 py-2.5 min-w-[260px]">
                    <RevokeKeyForm id={k.id} area="admin" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="mt-10 text-lg font-bold">{t("fiscal.title")}</h2>
      <p className="mt-1 max-w-3xl text-sm text-ink-2">{t("fiscal.intro")}</p>
      {receipts.length === 0 ? (
        <p className="mt-4 rounded-[10px] border border-line bg-surface p-6 text-ink-2" data-fiscal-empty>
          {t("fiscal.empty")}
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-[10px] border border-line bg-surface">
          <table className="w-full min-w-[820px] text-sm" data-fiscal-list>
            <thead className="bg-subtle text-left text-xs tracking-wide text-ink-3 uppercase">
              <tr>
                <th className="px-4 py-2.5">{t("col.store")}</th>
                <th className="px-4 py-2.5">{t("fiscal.order")}</th>
                <th className="px-4 py-2.5">{t("col.provider")}</th>
                <th className="px-4 py-2.5">{t("col.status")}</th>
                <th className="px-4 py-2.5">{t("fiscal.sum")}</th>
                <th className="px-4 py-2.5">{t("col.since")}</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {receipts.map((r) => (
                <tr key={r.id} className="border-t border-line align-top">
                  <td className="px-4 py-2.5">{pickText(r.store.name as LocalizedText, locale)}</td>
                  <td className="px-4 py-2.5 font-mono">{r.order.number}</td>
                  <td className="px-4 py-2.5">{t(`provider.${r.provider}`)}</td>
                  <td className="px-4 py-2.5">
                    <Chip tone="bg-warning-soft text-warning">{t(`fiscal.status.${r.status}`)}</Chip>
                    {r.lastError && <p className="mt-1 max-w-[280px] text-xs break-words text-ink-3">{r.lastError}</p>}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums">{(Number(r.totalTiyin) / 100).toLocaleString("ru-RU")}</td>
                  <td className="px-4 py-2.5 text-xs text-ink-3 tabular-nums">{time.format(r.createdAt)}</td>
                  <td className="px-4 py-2.5">
                    <FiscalRowActions id={r.id} canRetry={r.provider === "click" && r.status === "failed"} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// Admin "Audit jurnali" (Stage 7 B; PRD F11, S7, S25): who changed what and
// when, newest first, with filters, and a check of the whole hash chain.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHead, session } from "@/components/admin/pages";
import { auditQuery, snapshot, type AuditFilter } from "@/lib/audit";
import { pickText } from "@/lib/catalog";
import { HTML_LANG, type Locale } from "@/lib/routing";
import { checkAuditChain, listAudit } from "@/server/audit";
import { takeToken } from "@/server/rate-limit";

const field = "h-9 rounded-[10px] border border-line bg-surface px-3 text-sm";

export async function AdminAuditBody({ locale, filter, verify }: { locale: Locale; filter: AuditFilter; verify: boolean }) {
  const { actor } = await session(locale);
  const t = await getTranslations("audit");
  const c = await getTranslations("catalog");
  const page = await listAudit(actor, filter);
  if (!page) return <p className="mx-auto max-w-6xl px-6 py-10">{c("errors.forbidden")}</p>;
  // The check reads the whole log: a link that opens ?verify=1 again and again
  // must not turn into load (review 2026-12-20). 3 a minute per person.
  const allowed = verify && takeToken(`audit-verify:${actor.userId}`, 3, 60_000);
  const chain = allowed ? await checkAuditChain(actor) : null;
  const time = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "short", timeStyle: "medium", timeZone: "Asia/Tashkent" });
  const base = `/${locale}/audit`;
  const firstPage = { ...filter, before: null };

  return (
    <section className="mx-auto max-w-6xl px-6 py-10" data-audit>
      <PageHead
        title={t("title")}
        action={
          <Link href={`${base}${auditQuery(firstPage, { verify: "1" })}`} className="btn" data-audit-verify>
            {t("verify")}
          </Link>
        }
      />
      <p className="mt-2 max-w-3xl text-sm text-ink-2">{t("intro")}</p>

      {verify && !allowed && (
        <p role="status" className="mt-4 rounded-[12px] border border-line bg-surface p-4 text-sm">
          {t("chainBusy")}
        </p>
      )}
      {chain && (
        <p
          role="status"
          data-chain={chain.ok ? "ok" : "broken"}
          className={`mt-4 rounded-[12px] border p-4 text-sm font-semibold ${chain.ok ? "border-mint/50 bg-mint/10" : "border-coral/60 bg-coral/10"}`}
        >
          {chain.ok ? `✓ ${t("chainOk", { n: chain.total })}` : `⚠ ${t("chainBroken", { id: chain.brokenId ?? "?" })}`}
        </p>
      )}

      <form method="get" action={base} className="mt-6 flex flex-wrap items-end gap-3 rounded-[12px] border border-line bg-surface p-4" data-audit-filter>
        <label className="grid gap-1 text-xs text-ink-2">
          {t("entity")}
          <select name="entity" defaultValue={filter.entity ?? ""} className={field}>
            <option value="">{t("all")}</option>
            {page.entities.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-ink-2">
          {t("action")}
          <input name="action" defaultValue={filter.action ?? ""} placeholder="store.update" className={field} maxLength={60} />
        </label>
        <label className="grid gap-1 text-xs text-ink-2">
          {t("who")}
          <select name="actor" defaultValue={filter.actor ?? ""} className={field}>
            <option value="">{t("all")}</option>
            {page.actors.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} · {u.email}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-ink-2">
          {t("store")}
          <select name="store" defaultValue={filter.store ?? ""} className={`${field} max-w-[220px]`}>
            <option value="">{t("all")}</option>
            {[...page.stores].sort((x, y) => pickText(x[1], locale).localeCompare(pickText(y[1], locale))).map(([id, name]) => (
              <option key={id} value={id}>
                {pickText(name, locale)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-ink-2">
          {t("from")}
          <input type="date" name="from" defaultValue={filter.from ?? ""} className={field} />
        </label>
        <label className="grid gap-1 text-xs text-ink-2">
          {t("to")}
          <input type="date" name="to" defaultValue={filter.to ?? ""} className={field} />
        </label>
        <button type="submit" className="btn btn-primary h-9">
          {t("apply")}
        </button>
        <Link href={base} className="text-sm font-semibold text-ink-3 hover:text-ink">
          {t("reset")}
        </Link>
      </form>

      <div className="mt-6 overflow-x-auto rounded-[12px] border border-line bg-surface">
        <table className="w-full text-sm">
          <thead className="text-left text-ink-2">
            <tr className="border-b border-line">
              <th className="px-4 py-2.5 font-semibold">#</th>
              <th className="px-4 py-2.5 font-semibold">{t("when")}</th>
              <th className="px-4 py-2.5 font-semibold">{t("who")}</th>
              <th className="px-4 py-2.5 font-semibold">{t("action")}</th>
              <th className="px-4 py-2.5 font-semibold">{t("object")}</th>
              <th className="px-4 py-2.5 font-semibold">{t("store")}</th>
            </tr>
          </thead>
          <tbody>
            {page.rows.map((r) => {
              const who = r.actorId ? page.people.get(r.actorId) : null;
              const store = r.storeId ? page.stores.get(r.storeId) : null;
              const before = snapshot(r.before);
              const after = snapshot(r.after);
              return (
                <tr key={r.id} className="border-b border-line align-top last:border-0" data-audit-row={r.id}>
                  <td className="px-4 py-2 text-ink-3 tabular-nums">{r.id}</td>
                  <td className="px-4 py-2 whitespace-nowrap tabular-nums">{time.format(r.at)}</td>
                  <td className="px-4 py-2">
                    {who ? (
                      <span title={who.email}>{who.name}</span>
                    ) : (
                      <span className="text-ink-3">{r.actorId ? t("deletedUser") : t(`kind.${r.actorKind === "system" ? "system" : "other"}`)}</span>
                    )}
                    {r.ip && <span className="block text-xs text-ink-3 tabular-nums">{r.ip}</span>}
                  </td>
                  <td className="px-4 py-2 font-mono text-xs">{r.action}</td>
                  <td className="px-4 py-2">
                    <span className="text-ink-2">{r.entity}</span>
                    {r.entityId && <span className="block max-w-[220px] truncate font-mono text-xs text-ink-3">{r.entityId}</span>}
                    {(before || after) && (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs font-semibold text-ink-2">{t("details")}</summary>
                        <div className="mt-2 grid gap-2 md:grid-cols-2">
                          {before && (
                            <div>
                              <p className="text-xs text-ink-3">{t("before")}</p>
                              <pre className="max-h-64 max-w-[420px] overflow-auto rounded-md bg-ink/5 p-2 text-xs">{before}</pre>
                            </div>
                          )}
                          {after && (
                            <div>
                              <p className="text-xs text-ink-3">{t("after")}</p>
                              <pre className="max-h-64 max-w-[420px] overflow-auto rounded-md bg-ink/5 p-2 text-xs">{after}</pre>
                            </div>
                          )}
                        </div>
                      </details>
                    )}
                  </td>
                  <td className="px-4 py-2">{store ? pickText(store, locale) : <span className="text-ink-3">—</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {page.rows.length === 0 && <p className="p-4 text-ink-2">{t("empty")}</p>}
      </div>

      <div className="mt-4 flex gap-3">
        {filter.before !== null && (
          <Link href={`${base}${auditQuery(firstPage)}`} className="btn">
            {t("newest")}
          </Link>
        )}
        {page.next && (
          <Link href={`${base}${auditQuery({ ...filter, before: BigInt(page.next) })}`} className="btn" data-audit-older>
            {t("older")}
          </Link>
        )}
      </div>
    </section>
  );
}

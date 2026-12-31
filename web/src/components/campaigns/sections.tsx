// Promo messages on the pages where the work already is (1.4.0; F33): the store's
// "Mijozlar", the mall's "Moderatsiya", the customer's "Xaridlarim".
import { getTranslations } from "next-intl/server";
import { pickText, type LocalizedText } from "@/lib/catalog";
import { HTML_LANG, type Locale } from "@/lib/routing";
import { requireStaff } from "@/components/staff/require-staff";
import { promoSubscribeAction } from "@/server/campaign-actions";
import { campaignActor, campaignQueue, promoSubscribed, storeCampaigns } from "@/server/campaigns";
import type { SiteCustomer } from "@/server/customer-auth";
import type { TenantContext } from "@/server/tenant";
import { CampaignDecision, MallCampaignForm, StoreCampaignForm } from "./CampaignForms";

const TONE: Record<string, string> = { pending: "bg-warning-soft text-warning", approved: "bg-success-soft text-success", rejected: "bg-coral/10 text-coral-ink" };

export async function StoreCampaignsSection({ locale, tenant }: { locale: Locale; tenant: TenantContext }) {
  const a = campaignActor(tenant);
  if (!a?.enabled) return null;
  const t = await getTranslations("campaigns");
  const { audience, smsUsed, smsMonthly, list } = await storeCampaigns(a);
  const time = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tashkent" });
  return (
    <section className="mt-10 rounded-[10px] border border-line bg-surface p-5" data-campaigns>
      <h2 className="text-lg font-semibold">{t("title")}</h2>
      <p className="mt-1 max-w-3xl text-sm text-ink-2">{t("intro")}</p>
      <p className="mt-2 text-sm font-semibold">
        {t("audience", { n: audience })} · {smsMonthly > 0 ? t("smsLeft", { left: Math.max(0, smsMonthly - smsUsed), all: smsMonthly }) : t("smsOff")}
      </p>
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <StoreCampaignForm />
        <ul className="grid content-start gap-2">
          {list.map((c) => (
            <li key={c.id} className="rounded-lg border border-line p-3 text-sm" data-campaign={c.status}>
              <p className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
                <span className={`rounded-full px-2 py-0.5 font-bold ${TONE[c.status]}`}>{t(`status.${c.status}`)}</span>
                {time.format(c.createdAt)}
                {c.status === "approved" && <span>{t("reached", { n: c.recipients })}</span>}
                {c.overLimit > 0 && <span className="text-warning">{t("overLimit", { n: c.overLimit })}</span>}
              </p>
              <p className="mt-1">{c.body}</p>
              {c.reviewNote && <p className="mt-1 text-coral-ink">{c.reviewNote}</p>}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export async function CampaignQueueSection({ locale }: { locale: Locale }) {
  const s = await requireStaff("admin", locale);
  const q = await campaignQueue({ userId: s.userId, access: s.access });
  if (!q) return null;
  const t = await getTranslations("campaigns");
  return (
    <section className="mt-12" data-campaign-queue={q.pending.length}>
      <h2 className="text-xl font-bold">{t("queueTitle")}</h2>
      <p className="mt-1 max-w-3xl text-sm text-ink-2">{t("queueIntro")}</p>
      {q.pending.length === 0 ? (
        <p className="mt-3 rounded-[10px] border border-line bg-surface p-5 text-sm text-ink-2">{t("queueEmpty")}</p>
      ) : (
        <ul className="mt-3 grid gap-3">
          {q.pending.map((c) => (
            <li key={c.id} className="grid gap-4 rounded-[10px] border border-line bg-surface p-4 md:grid-cols-[1fr_320px]">
              <div>
                <b>{c.store ? pickText(c.store.name as LocalizedText, locale) : t("mall")}</b>
                <p className="mt-1">{c.body}</p>
              </div>
              <CampaignDecision id={c.id} />
            </li>
          ))}
        </ul>
      )}
      {q.canWriteForMall && (
        <details className="mt-4 rounded-[10px] border border-line bg-surface p-4">
          <summary className="cursor-pointer font-semibold">{t("mallTitle", { n: q.mallAudience })}</summary>
          <div className="mt-3 max-w-xl">
            <MallCampaignForm />
          </div>
        </details>
      )}
    </section>
  );
}

/** The customer's switch: off until they press it themselves. */
export async function PromoSwitch({ customer }: { customer: SiteCustomer }) {
  const t = await getTranslations("campaigns");
  const on = await promoSubscribed(customer);
  return (
    <form action={promoSubscribeAction} className="glass grid justify-items-start gap-3 rounded-[22px] p-5" data-promo-switch={on ? "on" : "off"}>
      <h2 className="font-bold">{t("customerTitle")}</h2>
      <p className="text-sm text-ink-2">{t(on ? "customerOn" : "customerOff")}</p>
      <input type="hidden" name="on" value={on ? "0" : "1"} />
      <button className={on ? "text-sm font-semibold text-coral-ink hover:underline" : "rounded-full bg-primary px-5 py-2.5 font-bold text-on-primary"}>{t(on ? "unsubscribe" : "subscribe")}</button>
    </form>
  );
}

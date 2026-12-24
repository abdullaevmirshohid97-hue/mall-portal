// "Xaridlarim" (1.1.0; F43, S16): every purchase of this customer, online and at
// a till, the one-time till code, the bot link and erasing the account. Private.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { PromoSwitch } from "@/components/campaigns/sections";
import { pickText } from "@/lib/catalog";
import { formatPhone } from "@/lib/orders";
import { formatUzs } from "@/lib/products";
import { HTML_LANG, type Locale } from "@/lib/routing";
import { botUsername } from "@/lib/telegram";
import { customerTelegramUnlinkAction } from "@/server/customer-actions";
import { getCustomer } from "@/server/customer-auth";
import { customerTelegramLinked, listPurchases, type Purchase } from "@/server/customer-rights";
import { EraseForm, TelegramConnect, TillCode } from "./ProfileForms";

const card = "glass grid gap-3 rounded-[22px] p-5";

export async function ProfileBody({ locale }: { locale: Locale }) {
  const t = await getTranslations("shop");
  const c = await getCustomer();
  if (!c) redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/profile`)}`);
  const list = await listPurchases(c.id);
  const bot = botUsername(process.env.TELEGRAM_BOT_USERNAME);
  const linked = bot ? await customerTelegramLinked(c) : null;
  const day = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "medium", timeZone: "Asia/Tashkent" });
  return (
    <div className="relative z-[1] mx-auto w-full max-w-5xl px-4 py-8 sm:px-10">
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t("profile.title")}</h1>
      <p className="mt-2 text-sm text-ink-2">
        {c.name ? `${c.name} · ` : ""}
        {formatPhone(c.phone)}
      </p>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <section>
          <h2 className="mb-3 text-xl font-bold">{t("profile.purchases")}</h2>
          {list.length === 0 ? (
            <p className="glass rounded-[22px] p-6 text-ink-2">{t("profile.none")}</p>
          ) : (
            <ul className="grid gap-3" data-purchases>
              {list.map((p) => (
                <PurchaseCard key={p.id} p={p} locale={locale} />
              ))}
            </ul>
          )}
        </section>
        <aside className="grid content-start gap-4">
          <div className={card}>
            <h2 className="font-bold">{t("profile.tillCode")}</h2>
            <p className="text-sm text-ink-2">{t("profile.tillCodeIntro")}</p>
            <TillCode />
          </div>
          {bot && (
            <div className={card}>
              <h2 className="font-bold">{t("profile.bot")}</h2>
              <p className="text-sm text-ink-2">{linked ? t("profile.botLinked", { date: day.format(linked.at), id: linked.telegramId }) : t("profile.botIntro")}</p>
              {linked ? (
                <form action={customerTelegramUnlinkAction}>
                  <button className="text-sm font-semibold text-coral-ink hover:underline">{t("profile.unlinkBot")}</button>
                </form>
              ) : (
                <TelegramConnect />
              )}
            </div>
          )}
          <PromoSwitch customer={c} />
          <EraseForm locale={locale} />
          <Link href={`/${locale}/orders`} className="px-2 text-sm font-semibold text-sky underline-offset-4 hover:underline">
            ← {t("myOrders")}
          </Link>
        </aside>
      </div>
    </div>
  );
}

async function PurchaseCard({ p, locale }: { p: Purchase; locale: Locale }) {
  const t = await getTranslations("shop");
  const time = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tashkent" });
  const day = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "medium", timeZone: "Asia/Tashkent" });
  const sum = (n: number) => `${formatUzs(n)} ${t("sum")}`;
  const storeName = `${pickText(p.store.name, locale)}${p.store.unit ? ` · ${p.store.unit}` : ""}`;
  return (
    <li className={card} data-purchase={p.receipt}>
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {p.store.live ? (
          <Link href={`/${locale}/stores/${p.store.slug}`} className="font-bold hover:underline">
            {storeName}
          </Link>
        ) : (
          <b>{storeName}</b>
        )}
        <span className="text-sm text-ink-3">
          {time.format(p.createdAt)} · {t(`profile.${p.channel}`)} · № {p.receipt}
        </span>
        <b className="ml-auto tabular-nums">{sum(p.totalUzs)}</b>
      </p>
      <ul className="grid gap-2">
        {p.items.map((i, k) => (
          <li key={k} className="flex items-center gap-3 text-sm">
            {i.image ? (
              // eslint-disable-next-line @next/next/no-img-element -- our own ready-made WebP copy
              <img src={i.image} alt="" width={44} height={56} loading="lazy" className="h-14 w-11 rounded-lg object-cover" />
            ) : (
              <span className="h-14 w-11 rounded-lg bg-ink/6" aria-hidden />
            )}
            <span className="flex-1">
              {i.title}
              {i.variantLabel && <span className="text-ink-3"> · {i.variantLabel}</span>}
              <span className="text-ink-3"> × {i.qty}</span>
              {i.serials.length > 0 && <span className="block font-mono text-xs text-ink-3">S/N {i.serials.join(", ")}</span>}
            </span>
            <span className="tabular-nums">{sum(i.lineUzs)}</span>
          </li>
        ))}
      </ul>
      {(p.refundedUzs > 0 || p.returnUntil) && (
        <p className="text-xs text-ink-3">
          {p.refundedUzs > 0 && <span className="font-semibold text-coral-ink">{t("profile.refunded", { sum: sum(p.refundedUzs) })} </span>}
          {p.returnUntil && (
            <>
              {t("profile.returnUntil", { date: day.format(p.returnUntil) })}{" "}
              {p.orderNumber ? (
                <Link href={`/${locale}/orders/${p.orderNumber}`} className="font-semibold text-sky hover:underline">
                  {t("profile.returnOnline")}
                </Link>
              ) : (
                t("profile.returnTill", { n: p.receipt })
              )}
            </>
          )}
        </p>
      )}
    </li>
  );
}

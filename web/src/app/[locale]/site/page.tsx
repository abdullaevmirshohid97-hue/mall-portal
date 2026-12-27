import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import Link from "next/link";
import { RouteIllustration } from "@/components/site/RouteIllustration";
import { SiteHeader } from "@/components/site/SiteHeader";
import { Scene } from "@/components/ui/Scene";
import { isLocale } from "@/lib/routing";
import { MAX_QUERY } from "@/lib/search";

// Home page, design v8 "Lola" (was concept v2). Search and the store directory work (Stage 2D);
// the map (Stage 3) and promotions (Stage 4) link to their pages.
export default async function SiteHome({ params }: PageProps<"/[locale]/site">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("site.home");

  const features = [
    { key: "stores", color: "bg-violet" },
    { key: "map", color: "bg-green" },
    { key: "promos", color: "bg-orange" },
  ] as const;

  return (
    <main className="relative isolate flex-1 overflow-hidden">
      <Scene />

      <SiteHeader locale={locale} />

      <div className="relative z-10 mx-auto grid max-w-[1360px] gap-10 px-6 pt-14 pb-10 sm:px-10 lg:grid-cols-[1fr_430px] lg:items-center lg:gap-16 lg:px-20 lg:pt-20">
        <section>
          <p className="eyebrow">{t("eyebrow")}</p>
          <h1 className="mt-5 text-[44px] leading-[1.02] font-extrabold tracking-[-0.035em] sm:text-6xl lg:text-[76px]">
            {t.rich("heroTitle", { accent: (chunks) => <span className="text-grad">{chunks}</span> })}
          </h1>
          <p className="mt-6 max-w-[540px] text-base leading-relaxed text-ink-2 sm:text-lg">{t("heroLead")}</p>

          <form action={`/${locale}/stores`} method="get" role="search" className="glass mt-8 flex max-w-[620px] items-center gap-3 rounded-[16px] border-2 border-violet py-1.5 pr-1.5 pl-5">
            <label htmlFor="site-search" className="sr-only">
              {t("searchPlaceholder")}
            </label>
            <input
              id="site-search"
              name="q"
              type="search"
              maxLength={MAX_QUERY}
              placeholder={t("searchPlaceholder")}
              className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-3"
            />
            <button type="submit" className="btn btn-primary">
              {t("searchButton")}
            </button>
          </form>
          <p className="mt-3 pl-5 text-sm text-ink-3">{t("searchHint")}</p>
        </section>

        <article className="glass rounded-[30px] p-3.5 motion-safe:animate-[float_7s_ease-in-out_infinite]">
          <div className="overflow-hidden rounded-[20px] bg-canvas">
            <RouteIllustration escalator={t("escalator")} eta={t("routeEta")} />
          </div>
          <div className="px-2 pt-5 pb-1.5">
            <p className="eyebrow">{t("routeEyebrow")}</p>
            <h2 className="mt-3 text-[24px] leading-tight font-extrabold tracking-[-0.02em]">{t("routeTitle")}</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-2">{t("routeText")}</p>
          </div>
        </article>
      </div>

      <ul className="relative z-10 mx-auto grid max-w-[1360px] gap-4 px-6 pb-10 sm:px-10 md:grid-cols-3 lg:px-20">
        {features.map(({ key, color }) => {
          const href = { stores: "/stores", map: "/map", promos: "/promotions" }[key];
          const ready = Boolean(href);
          const body = (
            <>
              <div>
                <h3 className="flex items-center gap-2.5 text-lg font-bold">
                  <span className={`size-2.5 rounded-full ${color}`} aria-hidden="true" />
                  {t(`${key}Title`)}
                </h3>
                <p className="mt-1 text-sm text-ink-2">{t(`${key}Text`)}</p>
              </div>
              {ready ? (
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-violet-soft text-lg font-black text-violet" aria-hidden="true">→</span>
              ) : (
                <span className="rounded-full bg-orange-soft px-2.5 py-1.5 text-xs font-bold whitespace-nowrap text-orange-ink">{t("soon")}</span>
              )}
            </>
          );
          return (
            <li key={key}>
              {ready ? (
                <Link href={`/${locale}${href}`} className="glass flex h-full items-start justify-between gap-4 rounded-[20px] px-5 py-4 transition hover:-translate-y-0.5">
                  {body}
                </Link>
              ) : (
                <div className="glass flex h-full items-start justify-between gap-4 rounded-[20px] px-5 py-4">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </main>
  );
}

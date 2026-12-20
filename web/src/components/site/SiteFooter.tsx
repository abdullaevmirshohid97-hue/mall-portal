// Site footer (Stage 7 C; F28): the mall's own channels (Instagram, Telegram
// channel, Google Business, Yandex Maps) from the environment, and the mall's
// JSON-LD for search engines. Links are read at request time: the same build
// runs with different settings (DEPLOY.md).
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { isLocale } from "@/lib/routing";
import { channelLinks, jsonLd, mallJsonLd, MALL_NAME } from "@/lib/seo";
import { publicOrigin } from "@/server/seo";

export async function SiteFooter() {
  await connection();
  const raw = await getLocale();
  const locale = isLocale(raw) ? raw : "uz";
  const t = await getTranslations("site.footer");
  const links = channelLinks(process.env);
  return (
    <footer
      className="relative z-10 border-t border-line bg-canvas"
      data-site-footer
    >
      <div className="mx-auto flex w-full max-w-[1360px] flex-wrap items-center justify-between gap-4 px-6 py-8 text-sm text-ink-3 sm:px-10 lg:px-20">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: jsonLd(
              mallJsonLd(
                publicOrigin(),
                locale,
                links.map((l) => l.url),
              ),
            ),
          }}
        />
        <span>
          © {MALL_NAME} · {t("tagline")}
        </span>
        {links.length > 0 && (
          <nav aria-label={t("channels")} className="flex flex-wrap gap-2">
            {links.map((l) => (
              <a
                key={l.channel}
                href={l.url}
                target="_blank"
                rel="noopener"
                className="glass rounded-full px-3.5 py-1.5 font-semibold text-ink-2 hover:text-ink"
                data-channel={l.channel}
              >
                {t(`channel.${l.channel}`)}
              </a>
            ))}
          </nav>
        )}
      </div>
    </footer>
  );
}

"use client";
import { useTranslations } from "next-intl";
import { authClient } from "@/lib/auth-client";

export function SignOutButton({ locale, tone = "light" }: { locale: string; tone?: "light" | "chrome" }) {
  const t = useTranslations("auth");
  return (
    <button
      type="button"
      onClick={async () => {
        await authClient().signOut();
        // Full page load on purpose: no cached page survives a sign-out.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign(`/${locale}/login`);
      }}
      className={
        tone === "chrome"
          ? "rounded-xl border border-chrome-line px-3 py-1.5 text-left text-sm text-chrome-text hover:border-chrome-mute hover:text-chrome-strong"
          : "rounded-lg border border-ink/20 px-3 py-1.5 text-sm hover:border-coral hover:text-coral-ink"
      }
    >
      {t("signOut")}
    </button>
  );
}

"use client";
import { useTranslations } from "next-intl";
import { authClient } from "@/lib/auth-client";

export function SignOutButton({ locale }: { locale: string }) {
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
      className="rounded border border-ink/20 px-3 py-1 text-sm hover:border-coral hover:text-coral-ink"
    >
      {t("signOut")}
    </button>
  );
}

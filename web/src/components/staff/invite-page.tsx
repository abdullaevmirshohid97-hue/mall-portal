// The page an invitation link opens (admin.[domain]/{locale}/invite/{token}).
// Reachable without a session (PUBLIC_STAFF_PATHS). Opening it changes nothing.
import { getTranslations } from "next-intl/server";
import { pickText } from "@/lib/catalog";
import type { Locale } from "@/lib/routing";
import { viewInvitation } from "@/server/invitations";
import { AcceptInviteForm } from "./AcceptInviteForm";
import { StaffShell } from "./StaffShell";

export async function InvitePage({ locale, token }: { locale: Locale; token: string }) {
  const a = await getTranslations("admin");
  const t = await getTranslations("staff.accept");
  const invite = await viewInvitation(token);
  const state = invite?.state ?? "invalid";
  return (
    <StaffShell locale={locale} label={a("title")}>
      <section className="mx-auto w-full max-w-md flex-1 px-6 py-16">
        {invite && state === "open" ? (
          <>
            <h1 className="text-2xl font-bold tracking-tight">{t("title", { name: invite.name })}</h1>
            <p className="mt-2 text-sm text-ink-2">{t("intro", { role: pickText(invite.roleName, locale) })}</p>
            <p className="mt-4 rounded-xl bg-subtle px-4 py-3 text-sm">
              {t("account")}: <b>{invite.email}</b>
            </p>
            <div className="mt-6">
              <AcceptInviteForm token={token} locale={locale} email={invite.email} />
            </div>
            <p className="mt-4 text-xs text-ink-3">{t("next")}</p>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold tracking-tight">{t("unusableTitle")}</h1>
            <p className="mt-2 text-sm text-ink-2">{t(`unusable.${state}`)}</p>
          </>
        )}
      </section>
    </StaffShell>
  );
}

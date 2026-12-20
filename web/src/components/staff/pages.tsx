// Page bodies shared by admin.[domain] and kabinet.[domain]. The route files under
// app/[locale]/{admin,cabinet} only pass their area.
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import type { StaffArea } from "@/lib/areas";
import type { Locale } from "@/lib/routing";
import { pickText } from "@/lib/catalog";
import { AdminFrame, AdminHomeCards } from "@/components/admin/pages";
import { CabinetFrame, CabinetHomeBody } from "@/components/cabinet/pages";
import { LoginForm } from "./LoginForm";
import { requireStaff } from "./require-staff";
import { SignOutButton } from "./SignOutButton";
import { StaffShell } from "./StaffShell";
import { TwoFactorSetup } from "./TwoFactorSetup";
import { TelegramLink } from "@/components/cabinet/TelegramLink";
import { botUsername } from "@/lib/telegram";
import { telegramLinkOf } from "@/server/bot";

function Loading({ text }: { text: string }) {
  return <p className="mx-auto max-w-4xl px-6 py-16 text-ink/50">{text}</p>;
}

export async function StaffLoginPage({ area, locale, invited = false }: { area: StaffArea; locale: Locale; invited?: boolean }) {
  const t = await getTranslations(area);
  const s = await getTranslations("staff.accept");
  return (
    <StaffShell locale={locale} label={t("title")}>
      <section className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-16 md:py-24">
        {invited && (
          <p role="status" className="w-full max-w-sm rounded-xl bg-mint/15 px-4 py-3 text-sm font-semibold">
            ✓ {s("done")}
          </p>
        )}
        <LoginForm locale={locale} />
      </section>
    </StaffShell>
  );
}

export async function StaffHomePage({ area, locale }: { area: StaffArea; locale: Locale }) {
  if (area === "admin") {
    return (
      <AdminFrame locale={locale} active="home">
        <StaffHomeBody locale={locale} />
      </AdminFrame>
    );
  }
  return (
    <CabinetFrame locale={locale} active="home">
      <CabinetHomeBody locale={locale} />
    </CabinetFrame>
  );
}

async function StaffHomeBody({ locale }: { locale: Locale }) {
  const session = await requireStaff("admin", locale);
  const t = await getTranslations("admin");
  const a = await getTranslations("auth");
  const w = await getTranslations("work");
  return (
    <section className="mx-auto max-w-4xl px-6 py-16">
      <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
      <p className="mt-2 text-ink/70">{t("subtitle")}</p>
      <dl className="mt-8 grid gap-2 rounded-lg border border-ink/10 bg-surface p-6 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-ink/60">{a("signedInAs")}</dt>
        <dd className="font-medium">{session.name} · {session.email}</dd>
        <dt className="text-ink/60">{a("role")}</dt>
        <dd className="font-medium">{session.role === "superadmin" ? w("role.superadmin") : session.roleName ? pickText(session.roleName, locale) : "—"}</dd>
        <dt className="text-ink/60">2FA</dt>
        <dd className="font-medium">{session.twoFactorEnabled ? "✓" : "—"}</dd>
      </dl>
      <AdminHomeCards locale={locale} />
    </section>
  );
}

export async function StaffSecurityPage({ area, locale }: { area: StaffArea; locale: Locale }) {
  const Frame = area === "admin" ? AdminFrame : CabinetFrame;
  return (
    <Frame locale={locale} active="security">
      <StaffSecurityBody area={area} locale={locale} />
    </Frame>
  );
}

async function StaffSecurityBody({ area, locale }: { area: StaffArea; locale: Locale }) {
  const session = await requireStaff(area, locale, { allowWithoutTwoFactor: true });
  const a = await getTranslations("auth");
  return (
    <section className="mx-auto max-w-4xl px-6 py-16">
      <h1 className="text-2xl font-bold tracking-tight">{a("securityTitle")}</h1>
      {session.twoFactorEnabled ? (
        <p className="mt-6 rounded border border-mint/40 bg-mint/15 p-4">{a("securityOn")}</p>
      ) : (
        <>
          {session.mustSetUpTwoFactor && (
            <p className="mt-4 rounded border border-sun/50 bg-sun/15 p-4 text-sm">{a("securityRequired")}</p>
          )}
          <div className="mt-8">
            <TwoFactorSetup locale={locale} />
          </div>
        </>
      )}
      {area === "cabinet" && <TelegramCard userId={session.userId} />}
    </section>
  );
}

async function TelegramCard({ userId }: { userId: string }) {
  const link = await telegramLinkOf(userId);
  return <TelegramLink linkedAt={link ? link.linkedAt.toISOString() : null} telegramId={link?.telegramId ?? null} botReady={Boolean(botUsername(process.env.TELEGRAM_BOT_USERNAME))} />;
}

// Page bodies shared by admin.[domain] and kabinet.[domain]. The route files under
// app/[locale]/{admin,cabinet} only pass their area.
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import type { StaffArea } from "@/lib/areas";
import type { Locale } from "@/lib/routing";
import { AdminFrame, AdminHomeCards } from "@/components/admin/pages";
import { LoginForm } from "./LoginForm";
import { requireStaff } from "./require-staff";
import { SignOutButton } from "./SignOutButton";
import { StaffShell } from "./StaffShell";
import { TwoFactorSetup } from "./TwoFactorSetup";

function Loading({ text }: { text: string }) {
  return <p className="mx-auto max-w-4xl px-6 py-16 text-ink/50">{text}</p>;
}

export async function StaffLoginPage({ area, locale }: { area: StaffArea; locale: Locale }) {
  const t = await getTranslations(area);
  return (
    <StaffShell locale={locale} label={t("title")}>
      <section className="flex flex-1 items-center px-6 py-16 md:py-24">
        <LoginForm locale={locale} />
      </section>
    </StaffShell>
  );
}

export async function StaffHomePage({ area, locale }: { area: StaffArea; locale: Locale }) {
  if (area === "admin") {
    return (
      <AdminFrame locale={locale} active="home">
        <StaffHomeBody area={area} locale={locale} />
      </AdminFrame>
    );
  }
  const t = await getTranslations(area);
  const a = await getTranslations("auth");
  return (
    <StaffShell locale={locale} label={t("title")} actions={<SignOutButton locale={locale} />}>
      {/* Reads the session cookie -> must render per request, inside Suspense. */}
      <Suspense fallback={<Loading text={a("loading")} />}>
        <StaffHomeBody area={area} locale={locale} />
      </Suspense>
    </StaffShell>
  );
}

async function StaffHomeBody({ area, locale }: { area: StaffArea; locale: Locale }) {
  const session = await requireStaff(area, locale);
  const t = await getTranslations(area);
  const a = await getTranslations("auth");
  const c = await getTranslations("common");
  return (
    <section className="mx-auto max-w-4xl px-6 py-16">
      <h1 className="text-4xl font-extrabold tracking-tight">{t("title")}</h1>
      <p className="mt-2 text-ink/70">{t("subtitle")}</p>
      <dl className="mt-8 grid gap-2 rounded-lg border border-ink/10 bg-surface p-6 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-ink/60">{a("signedInAs")}</dt>
        <dd className="font-medium">{session.name} · {session.email}</dd>
        <dt className="text-ink/60">{a("role")}</dt>
        <dd className="font-medium">{session.role}</dd>
        <dt className="text-ink/60">2FA</dt>
        <dd className="font-medium">{session.twoFactorEnabled ? "✓" : "—"}</dd>
      </dl>
      {area === "admin" ? (
        <AdminHomeCards locale={locale} />
      ) : (
        <p className="mt-6 rounded-lg border border-ink/10 bg-surface p-6 text-sm">{c("soon")}</p>
      )}
    </section>
  );
}

export async function StaffSecurityPage({ area, locale }: { area: StaffArea; locale: Locale }) {
  if (area === "admin") {
    return (
      <AdminFrame locale={locale} active="security">
        <StaffSecurityBody area={area} locale={locale} />
      </AdminFrame>
    );
  }
  const t = await getTranslations(area);
  const a = await getTranslations("auth");
  return (
    <StaffShell locale={locale} label={t("title")} actions={<SignOutButton locale={locale} />}>
      <Suspense fallback={<Loading text={a("loading")} />}>
        <StaffSecurityBody area={area} locale={locale} />
      </Suspense>
    </StaffShell>
  );
}

async function StaffSecurityBody({ area, locale }: { area: StaffArea; locale: Locale }) {
  const session = await requireStaff(area, locale, { allowWithoutTwoFactor: true });
  const a = await getTranslations("auth");
  return (
    <section className="mx-auto max-w-4xl px-6 py-16">
      <h1 className="text-4xl font-extrabold tracking-tight">{a("securityTitle")}</h1>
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
    </section>
  );
}

// "Xodimlar va rollar" (Stage 4 E2, F48): superadmin only. Route files under
// app/[locale]/admin/staff only unwrap params.
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { pickText } from "@/lib/catalog";
import { SECTIONS, canManageStaff, type SectionLevels } from "@/lib/permissions";
import { HTML_LANG, type Locale } from "@/lib/routing";
import * as staff from "@/server/staff";
import { requireStaff } from "@/components/staff/require-staff";
import { RoleDeleteForm, RoleForm } from "./RoleForm";
import { StaffAccessButton, StaffRoleSelect } from "./StaffRowActions";
import { InviteForm, RevokeInviteButton } from "./InviteForm";
import { SmsLimitsForm } from "./SmsLimitsForm";
import * as invitations from "@/server/invitations";
import { getSmsSettings } from "@/server/settings";

async function superadmin(locale: Locale): Promise<staff.Actor> {
  const s = await requireStaff("admin", locale);
  // Not "forbidden": a page that is not yours does not exist for you.
  if (!canManageStaff(s.access)) notFound();
  return { userId: s.userId, access: s.access };
}

const LEVEL_TONE = { none: "text-ink-3", view: "text-ink-2", edit: "font-semibold text-ink" } as const;

async function SectionSummary({ sections }: { sections: SectionLevels }) {
  const t = await getTranslations("staff");
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
      {SECTIONS.map((s) => (
        <li key={s} className={LEVEL_TONE[sections[s]]}>
          {t(`sectionShort.${s}`)}: {t(`level.${sections[s]}`)}
        </li>
      ))}
    </ul>
  );
}

export async function StaffBody({ locale }: { locale: Locale }) {
  const who = await superadmin(locale);
  const t = await getTranslations("staff");
  const [people, roles, invites, sms] = await Promise.all([staff.listStaff(who), staff.listRoles(who), invitations.listInvitations(who), getSmsSettings(who)]);
  if (!people || !roles || !invites || !sms) notFound();
  const date = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "medium", timeZone: "Asia/Tashkent" });
  const dateTime = new Intl.DateTimeFormat(HTML_LANG[locale], { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tashkent" });
  const roleOptions = roles.map((r) => ({ id: r.id, name: pickText(r.name, locale) }));

  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
      <p className="mt-2 max-w-3xl text-sm text-ink-2">{t("intro")}</p>

      <h2 className="mt-8 text-lg font-bold">{t("people")}</h2>
      <div className="mt-3 overflow-x-auto rounded-[10px] border border-line bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="bg-subtle text-xs text-ink-3">
            <tr className="border-b border-line">
              <th className="px-5 py-3 font-semibold">{t("col.name")}</th>
              <th className="px-5 py-3 font-semibold">{t("col.role")}</th>
              <th className="px-5 py-3 font-semibold">2FA</th>
              <th className="px-5 py-3 font-semibold">{t("col.status")}</th>
            </tr>
          </thead>
          <tbody>
            {people.map((p) => {
              const self = p.id === who.userId;
              return (
                <tr key={p.id} className="border-b border-line align-top last:border-0" data-user={p.email}>
                  <td className="px-5 py-3.5">
                    <b className="block">
                      {p.name}
                      {self && <span className="ml-1.5 text-xs font-normal text-ink-3">({t("you")})</span>}
                    </b>
                    <span className="block text-xs text-ink-3">
                      {p.email} · {date.format(p.createdAt)}
                    </span>
                  </td>
                  <td className="px-5 py-3.5">
                    {p.kind === "superadmin" ? (
                      <span className="font-semibold">{t("superadmin")}</span>
                    ) : (
                      <StaffRoleSelect userId={p.id} roleId={p.roleId ?? ""} roles={roleOptions} />
                    )}
                  </td>
                  <td className="px-5 py-3.5">{p.twoFactorEnabled ? "✓" : "—"}</td>
                  <td className="px-5 py-3.5">
                    <span className={`mb-1.5 block text-xs font-bold ${p.disabled ? "text-coral-ink" : "text-ink-2"}`}>
                      {p.disabled ? t("disabled") : t("active")}
                    </span>
                    {p.kind === "staff" && !self && <StaffAccessButton userId={p.id} disabled={p.disabled} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-ink-3">{t("peopleNote")}</p>

      <div className="mt-10 grid gap-6 lg:grid-cols-[1fr_460px] lg:items-start">
        <div>
          <h2 className="text-lg font-bold">{t("invite.pending")}</h2>
          {invites.length === 0 ? (
            <p className="mt-3 rounded-[10px] border border-line bg-surface p-5 text-sm text-ink-2">{t("invite.none")}</p>
          ) : (
            <ul className="mt-3 grid gap-2">
              {invites.map((i) => (
                <li key={i.id} data-invite={i.email} className="flex flex-wrap items-center gap-3 rounded-[10px] border border-line bg-surface p-4 text-sm">
                  <span className="min-w-0 flex-1">
                    <b className="block">{i.name}</b>
                    <span className="block text-xs text-ink-3">
                      {i.email} · {pickText(i.roleName, locale)}
                    </span>
                  </span>
                  <span className={`text-xs font-bold ${i.state === "expired" ? "text-coral-ink" : "text-ink-2"}`}>
                    {i.state === "expired" ? t("invite.expired") : t("invite.until", { date: dateTime.format(i.expiresAt) })}
                  </span>
                  <RevokeInviteButton id={i.id} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-[10px] border border-line bg-surface p-5 sm:p-6">
          <h2 className="mb-4 text-lg font-bold">{t("invite.title")}</h2>
          <InviteForm locale={locale} roles={roleOptions} />
        </div>
      </div>

      <div className="mt-10 grid gap-6 lg:grid-cols-[1fr_460px] lg:items-start">
        <div>
          <h2 className="text-lg font-bold">{t("roles")}</h2>
          <ul className="mt-3 grid gap-3">
            {roles.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/${locale}/staff/roles/${r.id}`}
                  className="block rounded-[10px] border border-line bg-surface p-4 transition hover:-translate-y-0.5 hover:shadow-lg"
                >
                  <span className="flex flex-wrap items-baseline gap-2">
                    <b>{pickText(r.name, locale)}</b>
                    {r.systemKey && <span className="rounded bg-ink/8 px-1.5 text-[11px] text-ink-2">{t("builtIn")}</span>}
                    <span className="ml-auto text-xs text-ink-3">{t("usersCount", { count: r.userCount })}</span>
                  </span>
                  <span className="mt-2 block">
                    <SectionSummary sections={r.sections} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-[10px] border border-line bg-surface p-5 sm:p-6">
          <h2 className="mb-4 text-lg font-bold">{t("newRole")}</h2>
          <RoleForm locale={locale} initial={{ name: {}, sections: {} }} />
        </div>
      </div>

      <div className="mt-10 rounded-[10px] border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-lg font-bold">{t("sms.title")}</h2>
        <p className="mt-1 mb-4 max-w-3xl text-sm text-ink-2">{t("sms.intro", { hour: sms.lastHour, day: sms.lastDay })}</p>
        {sms.limits.otpSite === 0 && <p role="note" className="mb-4 rounded-lg bg-warning-soft px-3 py-2 text-sm font-semibold text-warning">{t("sms.siteOff")}</p>}
        <SmsLimitsForm limits={sms.limits} />
      </div>
    </section>
  );
}

export async function RoleEditBody({ locale, id, created }: { locale: Locale; id: string; created: boolean }) {
  const who = await superadmin(locale);
  const t = await getTranslations("staff");
  const role = await staff.getRole(who, id);
  if (!role) notFound();
  return (
    <section className="mx-auto max-w-3xl px-6 py-10">
      <Link href={`/${locale}/staff`} className="text-sm font-semibold text-ink-3 hover:text-ink">
        {t("back")}
      </Link>
      <h1 className="mt-3 text-2xl font-bold tracking-tight">{pickText(role.name, locale)}</h1>
      <p className="mt-1 text-sm text-ink-2">{t("usersCount", { count: role.userCount })}</p>
      {created && (
        <p role="status" className="mt-4 rounded-xl bg-mint/15 px-4 py-3 text-sm font-semibold">
          ✓ {t("created")}
        </p>
      )}
      <div className="mt-6 rounded-[10px] border border-line bg-surface p-5 sm:p-6">
        <RoleForm id={role.id} locale={locale} initial={{ name: role.name, sections: role.sections }} />
      </div>
      {!role.systemKey && (
        <div className="mt-5 rounded-[10px] border border-coral/30 p-5">
          {role.userCount > 0 ? (
            <p className="text-sm text-ink-2">{t("inUseHint", { count: role.userCount })}</p>
          ) : (
            <RoleDeleteForm id={role.id} locale={locale} />
          )}
        </div>
      )}
    </section>
  );
}

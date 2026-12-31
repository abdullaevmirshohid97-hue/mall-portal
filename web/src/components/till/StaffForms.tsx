"use client";
// Staff page forms (Stage 13; F42, F44): role permissions, people, PINs.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { inputClass } from "@/components/admin/fields";
import { PAY_TYPES, ROLE_FLAGS } from "@/lib/till";
import { addStaffAction, resetPinAction, saveRoleAction, setStaffActiveAction, updateStaffAction, type TillFormState } from "@/server/till-actions";

const INIT = { attempt: 0 } as TillFormState;

/** The owner's 2FA code: every change here needs it (the till shares this session). */
function CodeField() {
  const t = useTranslations("till");
  return (
    <label className="text-sm font-semibold">
      {t("fields.code")}
      <input name="code" inputMode="numeric" autoComplete="one-time-code" required pattern="\d{6}" maxLength={6} className={`${inputClass} w-32`} />
    </label>
  );
}

function Result({ s }: { s: TillFormState }) {
  const t = useTranslations("till");
  if (s.saved) return <p className="text-sm font-semibold text-success">{t("saved")}</p>;
  const code = s.errors ? (s.errors._form ?? Object.values(s.errors)[0]) : undefined;
  if (!code) return null;
  const field = s.errors ? Object.keys(s.errors).find((k) => k !== "_form") : undefined;
  return (
    <p role="alert" className="text-sm font-semibold text-coral-ink">
      {field && t.has(`fields.${field}`) ? `${t(`fields.${field}`)}: ` : ""}
      {t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.invalid")}
    </p>
  );
}

export type RoleRow = { id: string; key: string | null; name: string; discountLimitPct: number; archived: boolean } & Record<(typeof ROLE_FLAGS)[number], boolean>;

/** One role: a row of switches. A new role is the same form with no id. */
export function RoleForm({ role }: { role: RoleRow | null }) {
  const t = useTranslations("till");
  const [s, act, busy] = useActionState(saveRoleAction, INIT);
  const name = role ? (role.key && role.name === role.key ? t(`roles.${role.key}`) : role.name) : "";
  return (
    <form action={act} className="grid gap-2 rounded-[10px] border border-line bg-surface p-4" data-role-form={role?.key ?? "new"}>
      <input type="hidden" name="id" value={role?.id ?? ""} />
      <label className="text-sm font-semibold">
        {t("roleName")}
        <input name="name" defaultValue={name} required maxLength={40} className={inputClass} />
      </label>
      <div className="grid gap-1 sm:grid-cols-2">
        {ROLE_FLAGS.map((f) => (
          <label key={f} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name={f} defaultChecked={role ? role[f] : false} />
            {t(`flags.${f}`)}
          </label>
        ))}
      </div>
      <label className="text-sm font-semibold">
        {t("discountLimit")}
        <input name="discountLimitPct" type="number" min={0} max={90} defaultValue={role?.discountLimitPct ?? 0} className={`${inputClass} w-28`} />
      </label>
      <CodeField />
      <button disabled={busy} className="justify-self-start rounded-full bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-50">
        {role ? t("save") : t("addRole")}
      </button>
      <Result s={s} />
    </form>
  );
}

export type StaffRow = { id: string; name: string; phone: string | null; roleId: string; payType: string; baseSalaryUzs: number; kpiPercent: string; planUzs: number | null; bonusUzs: number; categoryKpi: Record<string, string> };

function StaffFields({ roles, staff }: { roles: { id: string; label: string }[]; staff: StaffRow | null }) {
  const t = useTranslations("till");
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="text-sm font-semibold">
        {t("fields.name")}
        <input name="name" defaultValue={staff?.name} required maxLength={80} className={inputClass} />
      </label>
      <label className="text-sm font-semibold">
        {t("fields.phone")}
        <input name="phone" defaultValue={staff?.phone ?? ""} inputMode="tel" className={inputClass} />
      </label>
      <label className="text-sm font-semibold">
        {t("fields.roleId")}
        <select name="roleId" defaultValue={staff?.roleId ?? roles[0]?.id} required className={inputClass}>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-semibold">
        {t("fields.payType")}
        <select name="payType" defaultValue={staff?.payType ?? "both"} className={inputClass}>
          {PAY_TYPES.map((p) => (
            <option key={p} value={p}>
              {t(`payTypes.${p}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-semibold">
        {t("fields.baseSalaryUzs")}
        <input name="baseSalaryUzs" type="number" min={0} defaultValue={staff?.baseSalaryUzs ?? 0} className={inputClass} />
      </label>
      <label className="text-sm font-semibold">
        {t("fields.kpiPercent")}
        <input name="kpiPercent" inputMode="decimal" defaultValue={staff?.kpiPercent ?? "0"} className={inputClass} />
      </label>
      <label className="text-sm font-semibold">
        {t("fields.planUzs")}
        <input name="planUzs" type="number" min={0} defaultValue={staff?.planUzs ?? ""} className={inputClass} />
      </label>
      <label className="text-sm font-semibold">
        {t("fields.bonusUzs")}
        <input name="bonusUzs" type="number" min={0} defaultValue={staff?.bonusUzs ?? 0} className={inputClass} />
      </label>
    </div>
  );
}

export function AddStaffForm({ roles }: { roles: { id: string; label: string }[] }) {
  const t = useTranslations("till");
  const [s, act, busy] = useActionState(addStaffAction, INIT);
  return (
    <form action={act} key={s.saved ? s.attempt : "form"} className="grid gap-3 rounded-[10px] border border-line bg-surface p-4" data-add-staff>
      <h3 className="font-semibold">{t("addStaff")}</h3>
      <StaffFields roles={roles} staff={null} />
      <label className="text-sm font-semibold">
        {t("fields.pin")}
        <input name="pin" type="password" inputMode="numeric" autoComplete="new-password" required pattern="\d{4,6}" className={`${inputClass} w-40`} />
        <span className="block text-xs font-normal text-ink-3">{t("pinHint")}</span>
      </label>
      <CodeField />
      <button disabled={busy} className="justify-self-start rounded-full bg-success px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
        {t("addStaff")}
      </button>
      <Result s={s} />
    </form>
  );
}

/** Another percent for some categories; an empty field = the person's own percent. */
function CategoryKpiFields({ categories, staff }: { categories: { id: string; label: string }[]; staff: StaffRow }) {
  const t = useTranslations("till");
  const set = Object.keys(staff.categoryKpi).length;
  return (
    <details className="rounded-[10px] border border-line p-3" data-category-kpi>
      <summary className="cursor-pointer text-sm font-semibold">{t("categoryKpi", { n: set })}</summary>
      <p className="mt-1 text-xs text-ink-3">{t("categoryKpiHint", { pct: staff.kpiPercent })}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {categories.map((c) => (
          <label key={c.id} className="flex items-center justify-between gap-3 text-sm">
            {c.label}
            <input name={`cat.${c.id}`} inputMode="decimal" defaultValue={staff.categoryKpi[c.id] ?? ""} placeholder={staff.kpiPercent} className={`${inputClass} mt-0 w-24`} />
          </label>
        ))}
      </div>
    </details>
  );
}

export function EditStaffForm({ roles, categories, staff, active }: { roles: { id: string; label: string }[]; categories: { id: string; label: string }[]; staff: StaffRow; active: boolean }) {
  const t = useTranslations("till");
  const [s, act, busy] = useActionState(updateStaffAction, INIT);
  const [ps, pinAct, pinBusy] = useActionState(resetPinAction, INIT);
  const [as, activeAct, activeBusy] = useActionState(setStaffActiveAction, INIT);
  return (
    <div className="grid gap-3">
      <form action={act} className="grid gap-3">
        <input type="hidden" name="id" value={staff.id} />
        <StaffFields roles={roles} staff={staff} />
        <CategoryKpiFields categories={categories} staff={staff} />
        <CodeField />
        <button disabled={busy} className="justify-self-start rounded-full bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-50">
          {t("save")}
        </button>
        <Result s={s} />
      </form>
      <form action={pinAct} key={ps.saved ? ps.attempt : "pin"} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="id" value={staff.id} />
        <label className="text-sm font-semibold">
          {t("newPin")}
          <input name="pin" type="password" inputMode="numeric" autoComplete="new-password" required pattern="\d{4,6}" className={`${inputClass} w-40`} />
        </label>
        <CodeField />
        <button disabled={pinBusy} className="rounded-full bg-ink/10 px-4 py-2 text-sm font-semibold disabled:opacity-50">
          {t("resetPin")}
        </button>
        <Result s={ps} />
      </form>
      <form action={activeAct} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="id" value={staff.id} />
        <CodeField />
        <input type="hidden" name="active" value={active ? "0" : "1"} />
        <button disabled={activeBusy} className={`text-sm font-semibold underline-offset-4 hover:underline ${active ? "text-coral-ink" : "text-success"}`}>
          {active ? t("deactivate") : t("activate")}
        </button>
        <Result s={as} />
      </form>
    </div>
  );
}

/** The browser's print window saves the pay table as PDF (or prints it). */
export function PrintButton() {
  const t = useTranslations("till");
  return (
    <button type="button" onClick={() => window.print()} className="rounded-full border border-line px-4 py-1.5 text-sm font-semibold hover:bg-ink/5" data-print-pay>
      {t("exportPdf")}
    </button>
  );
}

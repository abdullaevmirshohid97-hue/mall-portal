"use client";
// One staff member's controls on "Xodimlar va rollar": move to another role, or take
// access away / give it back. The server checks again (superadmin, not yourself).
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import type { FormState } from "@/server/catalog-actions";
import { setStaffDisabledAction, setStaffRoleAction } from "@/server/staff-actions";
import { FormMessage, StepUpField } from "./fields";

const small = "rounded-lg border border-line-strong px-3 py-1.5 text-sm font-semibold hover:bg-ink/5 disabled:opacity-60";

export function StaffRoleSelect({
  userId,
  roleId,
  roles,
}: {
  userId: string;
  roleId: string;
  roles: { id: string; name: string }[];
}) {
  const t = useTranslations("staff");
  const [state, action, pending] = useActionState<FormState, FormData>(setStaffRoleAction, { attempt: 0 });
  return (
    <form action={action} className="grid gap-1.5" key={`${roleId}-${state.attempt}`}>
      <input type="hidden" name="userId" value={userId} />
      <span className="flex gap-1.5">
        <select name="roleId" defaultValue={roleId} aria-label={t("col.role")} className="min-w-0 rounded-lg border border-line bg-surface px-2 py-1.5 text-sm">
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        <button type="submit" className={small} disabled={pending} title={t("roleChangeNote")}>
          {t("changeRole")}
        </button>
      </span>
      <StepUpField compact error={state.errors?.code} />
      <FormMessage errors={state.errors} savedText="" />
    </form>
  );
}

export function StaffAccessButton({ userId, disabled }: { userId: string; disabled: boolean }) {
  const t = useTranslations("staff");
  const [state, action, pending] = useActionState<FormState, FormData>(setStaffDisabledAction, { attempt: 0 });
  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (!disabled && !window.confirm(t("disableConfirm"))) event.preventDefault();
      }}
      className="grid gap-1.5"
    >
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="disabled" value={disabled ? "0" : "1"} />
      <StepUpField compact error={state.errors?.code} />
      <button type="submit" disabled={pending} className={`${small} ${disabled ? "" : "border-coral/60 text-coral-ink hover:bg-coral/10"}`}>
        {disabled ? t("enable") : t("disable")}
      </button>
      <FormMessage errors={state.errors} savedText="" />
    </form>
  );
}

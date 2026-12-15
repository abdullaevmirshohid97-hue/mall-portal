"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import type { Locale } from "@/lib/routing";
import { deleteCategoryAction, deleteStoreAction, type FormState } from "@/server/catalog-actions";
import { FormMessage, SubmitButton } from "./fields";

/** Delete with a confirmation dialog. The server checks the role again. */
export function DeleteForm({ kind, id, locale }: { kind: "store" | "category"; id: string; locale: Locale }) {
  const t = useTranslations("catalog");
  const [state, action] = useActionState<FormState, FormData>(
    kind === "store" ? deleteStoreAction : deleteCategoryAction,
    { attempt: 0 },
  );
  const question = kind === "store" ? t("deleteStoreConfirm") : t("deleteCategoryConfirm");

  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (!window.confirm(question)) event.preventDefault();
      }}
      className="grid gap-3"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="locale" value={locale} />
      <FormMessage errors={state.errors} savedText="" />
      <div>
        <SubmitButton label={t("delete")} pendingLabel={t("saving")} danger />
      </div>
    </form>
  );
}

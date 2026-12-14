"use client";

import { useTranslations } from "next-intl";
import type { Locale } from "@/lib/routing";
import { deleteProductAction } from "@/server/product-actions";
import { SubmitButton } from "@/components/admin/fields";

/** Delete with a confirmation; the server checks the store and permission again. */
export function ProductDeleteButton({ id, locale }: { id: string; locale: Locale }) {
  const t = useTranslations("products");
  return (
    <form
      action={deleteProductAction}
      onSubmit={(e) => {
        if (!window.confirm(t("deleteConfirm"))) e.preventDefault();
      }}
      className="border-t border-line pt-4"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="locale" value={locale} />
      <SubmitButton label={t("delete")} pendingLabel={t("saving")} danger />
    </form>
  );
}

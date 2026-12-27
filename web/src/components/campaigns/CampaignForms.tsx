"use client";
// Promo message forms (1.4.0; F33): the store writes, the mall decides or writes
// to everybody, the customer leaves with one press.
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { StepUpField, inputClass } from "@/components/admin/fields";
import { createCampaignAction, decideCampaignAction, mallCampaignAction, unsubscribeAction, type CampaignFormState } from "@/server/campaign-actions";

const INIT: CampaignFormState = { attempt: 0 };

function Note({ s }: { s: CampaignFormState }) {
  const t = useTranslations("campaigns");
  const code = s.errors && (s.errors._form ?? s.errors.body ?? s.errors.note);
  if (s.saved) return <p role="status" className="text-sm font-semibold text-success">{s.recipients === undefined ? t("sentToReview") : t("queued", { n: s.recipients })}</p>;
  if (!code) return null;
  return (
    <p role="alert" className="text-sm font-semibold text-coral-ink">
      {t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.invalid")}
    </p>
  );
}

function Body({ s }: { s: CampaignFormState }) {
  const t = useTranslations("campaigns");
  return (
    <label className="text-sm font-semibold">
      {t("body")}
      <textarea name="body" required minLength={10} maxLength={200} rows={3} defaultValue={s.body ?? ""} className={`${inputClass} font-normal`} />
      <span className="mt-1 block text-xs font-normal text-ink-3">{t("bodyHint")}</span>
    </label>
  );
}

export function StoreCampaignForm() {
  const t = useTranslations("campaigns");
  const [s, act, busy] = useActionState(createCampaignAction, INIT);
  return (
    <form action={act} key={s.attempt} className="grid gap-3" data-campaign-new>
      <Body s={s} />
      <button disabled={busy} className="justify-self-start rounded-full bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-50">
        {t("send")}
      </button>
      <Note s={s} />
    </form>
  );
}

export function MallCampaignForm() {
  const t = useTranslations("campaigns");
  const [s, act, busy] = useActionState(mallCampaignAction, INIT);
  return (
    <form
      action={act}
      key={s.attempt}
      onSubmit={(e) => {
        if (!window.confirm(t("mallConfirm"))) e.preventDefault();
      }}
      className="grid gap-3"
      data-campaign-mall
    >
      <Body s={s} />
      <StepUpField error={s.errors?.code} />
      <button disabled={busy} className="justify-self-start rounded-full bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-50">
        {t("sendMall")}
      </button>
      <Note s={s} />
    </form>
  );
}

export function CampaignDecision({ id }: { id: string }) {
  const t = useTranslations("campaigns");
  const [s, act, busy] = useActionState(decideCampaignAction, INIT);
  return (
    <form action={act} className="grid gap-2" data-campaign-decide={id}>
      <input type="hidden" name="id" value={id} />
      <input name="note" maxLength={300} placeholder={t("rejectReason")} aria-label={t("rejectReason")} className={`${inputClass} mt-0 text-sm`} />
      <div className="flex gap-2">
        <button name="decision" value="approve" disabled={busy} className="rounded-full bg-success px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
          {t("approve")}
        </button>
        <button name="decision" value="reject" disabled={busy} className="rounded-full border border-coral px-4 py-2 text-sm font-bold text-coral-ink disabled:opacity-50">
          {t("reject")}
        </button>
      </div>
      <Note s={s} />
    </form>
  );
}

export function UnsubscribeForm({ token }: { token: string }) {
  const t = useTranslations("campaigns");
  const [s, act, busy] = useActionState(unsubscribeAction, { done: false } as { done: boolean; bad?: boolean });
  if (s.done) return <p role="status" className="font-semibold">{t("unsubscribed")}</p>;
  return (
    <form action={act} className="grid justify-items-start gap-3" data-unsubscribe>
      <input type="hidden" name="token" value={token} />
      <p className="text-ink-2">{t("unsubscribeIntro")}</p>
      <button disabled={busy} className="rounded-full bg-primary px-5 py-2.5 font-bold text-on-primary disabled:opacity-50">
        {t("unsubscribe")}
      </button>
      {s.bad && <p role="alert" className="text-sm font-semibold text-coral-ink">{t("badLink")}</p>}
    </form>
  );
}

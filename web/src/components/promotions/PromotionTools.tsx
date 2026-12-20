"use client";
// Small promotion controls (F6): the banner upload with progress, and the
// hide / delete buttons. Shared by the cabinet and the admin.

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BANNER_SIZES } from "@/lib/promotions";
import { MAX_UPLOAD_BYTES, imageUrl, pickWidth, srcSet } from "@/lib/images";
import type { SmallPromoResult } from "@/server/promotion-actions";

function send(url: string, file: File, onProgress: (part: number) => void): Promise<{ ok: boolean; error?: string; status?: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      try {
        resolve(JSON.parse(xhr.responseText));
      } catch {
        resolve({ ok: false, error: xhr.status === 413 ? "imageTooBig" : "unknown" });
      }
    };
    xhr.onerror = () => resolve({ ok: false, error: "network" });
    xhr.send(file);
  });
}

export function BannerUpload({
  uploadUrl,
  banner,
  canEdit,
  title,
}: {
  uploadUrl: string;
  banner: { id: string; widths: number[] } | null;
  canEdit: boolean;
  title: string;
}) {
  const t = useTranslations("promotions");
  const p = useTranslations("products");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [part, setPart] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const errorText = (code: string) => (p.has(`errors.${code}`) ? p(`errors.${code}`) : t.has(`errors.${code}`) ? t(`errors.${code}`) : code);

  async function upload(file: File | undefined) {
    if (!file) return;
    setError(null);
    setNotice(null);
    if (file.size > MAX_UPLOAD_BYTES) return setError(errorText("imageTooBig"));
    setPart(0);
    const r = await send(uploadUrl, file, setPart);
    setPart(null);
    if (input.current) input.current.value = "";
    if (!r.ok) return setError(errorText(r.error ?? "unknown"));
    if (r.status === "pending") setNotice(t("bannerPending"));
    router.refresh();
  }

  return (
    <div className="grid gap-3">
      <div className="relative aspect-[16/9] w-full overflow-hidden rounded-[12px] border border-line bg-subtle">
        {banner ? (
          // eslint-disable-next-line @next/next/no-img-element -- our own WebP sizes, see lib/images.ts
          <img src={imageUrl(banner.id, pickWidth(banner.widths, 960))} srcSet={srcSet(banner.id, banner.widths)} sizes={BANNER_SIZES} alt={title} className="size-full object-cover" />
        ) : (
          <span className="grid size-full place-items-center px-6 text-center text-sm text-ink-3">{t("noBanner")}</span>
        )}
        {part !== null && (
          <span className="absolute inset-x-0 bottom-0 h-1.5 bg-ink/10" role="progressbar" aria-valuenow={Math.round(part * 100)} aria-valuemin={0} aria-valuemax={100}>
            <span className="block h-full bg-saffron transition-[width]" style={{ width: `${Math.round(part * 100)}%` }} />
          </span>
        )}
      </div>
      <p className="text-xs text-ink-3">{t("bannerHint")}</p>
      {error && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-lg bg-lapis-soft px-3 py-2 text-sm text-lapis">
          {notice}
        </p>
      )}
      {canEdit && (
        <label className="btn w-fit cursor-pointer">
          {part !== null ? t("uploading") : banner ? t("replaceBanner") : t("addBanner")}
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={part !== null} onChange={(e) => void upload(e.target.files?.[0])} />
        </label>
      )}
    </div>
  );
}

/** Hide (off the site at once) and, when allowed, delete. */
export function PromotionButtons({
  id,
  locale,
  hide,
  remove,
  canHide,
}: {
  id: string;
  locale: string;
  hide?: (id: unknown) => Promise<SmallPromoResult>;
  remove?: (id: unknown, locale: unknown) => Promise<SmallPromoResult>;
  canHide: boolean;
}) {
  const t = useTranslations("promotions");
  const c = useTranslations("catalog");
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const run = (work: () => Promise<SmallPromoResult>) =>
    start(async () => {
      const r = await work();
      setError(r.ok ? null : c.has(`errors.${r.error}`) ? c(`errors.${r.error}`) : r.error);
    });

  return (
    <div className="grid gap-2">
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {hide && canHide && (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => run(() => hide(id))}>
            {t("hide")}
          </button>
        )}
        {remove &&
          (confirming ? (
            <>
              <button type="button" className="btn btn-sm border border-coral/60 text-coral-ink" disabled={busy} onClick={() => run(() => remove(id, locale))}>
                {t("deleteConfirm")}
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setConfirming(false)}>
                {t("cancel")}
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-sm" onClick={() => setConfirming(true)}>
              {t("delete")}
            </button>
          ))}
      </div>
    </div>
  );
}

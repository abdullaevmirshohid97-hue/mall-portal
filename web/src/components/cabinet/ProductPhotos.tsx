"use client";
// Product photos (PRD F38): pick or drop several files; they upload one by one
// (one server action each, so a 4K photo of up to 30 MB fits the body limit) with
// a progress bar. The first photo is the cover customers see in the list.

import { useState, useTransition, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { MAX_UPLOAD_BYTES, imageUrl, pickWidth, srcSet, type Quality } from "@/lib/images";
import { deleteProductImageAction, setProductCoverAction } from "@/server/product-actions";
import { Lightbox } from "@/components/media/Lightbox";

/**
 * Sends one file as the raw request body. XMLHttpRequest (not fetch) because it
 * reports upload progress, which matters for a 30 MB 4K photo on shop Wi-Fi.
 */
function sendPhoto(productId: string, file: File, onProgress: (part: number) => void): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/cabinet/products/${productId}/images`);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      try {
        resolve(JSON.parse(xhr.responseText) as { ok: boolean; error?: string });
      } catch {
        resolve({ ok: false, error: xhr.status === 413 ? "imageTooBig" : "unknown" });
      }
    };
    xhr.onerror = () => resolve({ ok: false, error: "network" });
    xhr.send(file);
  });
}

type Photo = { id: string; widths: number[]; width: number; height: number; quality: Quality };
type Progress = { done: number; total: number; part: number } | null;

export function ProductPhotos({ productId, images, max, canEdit }: { productId: string; images: Photo[]; max: number; canEdit: boolean }) {
  const t = useTranslations("products");
  const router = useRouter();
  const [progress, setProgress] = useState<Progress>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);
  const [busy, startTransition] = useTransition();
  const free = max - images.length;
  const errorText = (code: string) => (t.has(`errors.${code}`) ? t(`errors.${code}`) : code);

  async function upload(files: File[]) {
    if (!files.length || progress) return;
    const failed: string[] = [];
    const take = files.slice(0, Math.max(free, 0));
    for (const f of files.slice(take.length)) failed.push(t("photos.failed", { file: f.name, error: errorText("imageLimit") }));
    setErrors([]);
    setProgress({ done: 0, total: take.length, part: 0 });
    for (const [i, file] of take.entries()) {
      // Checked here too, so a 40 MB file is not sent for nothing.
      if (file.size > MAX_UPLOAD_BYTES) {
        failed.push(t("photos.failed", { file: file.name, error: errorText("imageTooBig") }));
      } else {
        const r = await sendPhoto(productId, file, (part) => setProgress({ done: i, total: take.length, part }));
        if (!r.ok) failed.push(t("photos.failed", { file: file.name, error: errorText(r.error ?? "unknown") }));
      }
      setProgress({ done: i + 1, total: take.length, part: 0 });
    }
    setErrors(failed);
    setProgress(null);
    router.refresh();
  }

  function run(action: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    startTransition(async () => {
      const r = await action();
      setErrors(r.ok ? [] : [errorText(r.error)]);
    });
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (canEdit) void upload([...e.dataTransfer.files]);
  };

  return (
    <section aria-labelledby="photos-title" className="rounded-[10px] border border-line bg-surface p-5">
      <div className="flex items-baseline gap-3">
        <h3 id="photos-title" className="text-lg font-bold">
          {t("photos.title")}
        </h3>
        <span className="text-sm text-ink-3 tabular-nums">{t("photos.count", { n: images.length, max })}</span>
      </div>
      <p className="mt-1 text-xs text-ink-3">{t("photos.hint")}</p>

      {images.length > 0 && (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {images.map((img, i) => (
            <li key={img.id} className="overflow-hidden rounded-[10px] border border-line bg-subtle">
              <button type="button" onClick={() => setViewing(i)} aria-label={`${t("viewPhoto")} ${i + 1}`} className="relative block aspect-[4/5] w-full cursor-zoom-in">
                {/* eslint-disable-next-line @next/next/no-img-element -- our own WebP sizes, see lib/images.ts */}
                <img
                  src={imageUrl(img.id, pickWidth(img.widths, 480))}
                  srcSet={srcSet(img.id, img.widths)}
                  sizes="(min-width: 720px) 220px, 45vw"
                  alt=""
                  decoding="async"
                  className="size-full object-cover"
                />
                {i === 0 && <span className="absolute top-2 left-2 rounded-md bg-saffron px-1.5 py-0.5 text-xs font-bold text-saffron-ink">{t("photos.cover")}</span>}
                <span
                  className={`absolute top-2 right-2 rounded-md px-1.5 py-0.5 text-xs font-bold ${
                    img.quality === "low" ? "bg-warning-soft text-warning" : "bg-surface/90 text-success"
                  }`}
                >
                  {t(`quality.${img.quality}`)}
                </span>
              </button>
              <div className="flex items-center gap-1 px-2 py-1.5 text-xs">
                <span className="text-ink-3 tabular-nums">
                  {img.width}×{img.height}
                </span>
                {canEdit && (
                  <span className="ml-auto flex gap-1">
                    {i > 0 && (
                      <button type="button" disabled={busy} onClick={() => run(() => setProductCoverAction(img.id))} className="rounded px-1.5 py-1 font-semibold text-lapis hover:bg-lapis-soft">
                        {t("photos.makeCover")}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`${t("photos.remove")} ${i + 1}`}
                      onClick={() => window.confirm(t("photos.removeConfirm")) && run(() => deleteProductImageAction(img.id))}
                      className="rounded px-1.5 py-1 font-semibold text-danger hover:bg-danger-soft"
                    >
                      ✕
                    </button>
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {canEdit && free > 0 && (
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
          className={`mt-4 flex cursor-pointer flex-col items-center gap-1 rounded-[10px] border-2 border-dashed px-4 py-6 text-center text-sm transition-colors ${
            over ? "border-lapis bg-lapis-soft" : "border-line-strong bg-canvas hover:border-lapis"
          } ${progress ? "pointer-events-none opacity-70" : ""}`}
        >
          <span className="btn btn-primary btn-sm pointer-events-none">+ {t("photos.add")}</span>
          <span className="text-ink-3">{t("photos.drop")}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="sr-only"
            disabled={Boolean(progress)}
            onChange={(e) => {
              const files = [...(e.currentTarget.files ?? [])];
              e.currentTarget.value = "";
              void upload(files);
            }}
          />
        </label>
      )}

      {progress && (
        <div className="mt-3" role="status" aria-live="polite">
          <div className="h-2 overflow-hidden rounded-full bg-subtle">
            <div className="h-full rounded-full bg-lapis transition-[width]" style={{ width: `${progress.total ? ((progress.done + progress.part) / progress.total) * 100 : 0}%` }} />
          </div>
          <p className="mt-1 text-xs text-ink-2 tabular-nums">{t("photos.uploading", { done: progress.done, total: progress.total })}</p>
        </div>
      )}
      {errors.length > 0 && (
        <ul role="alert" className="mt-3 grid gap-1 rounded-[10px] bg-danger-soft px-4 py-3 text-sm text-danger">
          {errors.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      )}
      {viewing !== null && images[viewing] && (
        <Lightbox
          photos={images}
          start={viewing}
          title={t("photos.title")}
          onClose={() => setViewing(null)}
          labels={{
            close: t("close"),
            prev: t("photoPrev"),
            next: t("photoNext"),
            zoomIn: t("zoomIn"),
            zoomOut: t("zoomOut"),
            counter: (n, total) => t("photoOf", { n, total }),
          }}
        />
      )}
    </section>
  );
}

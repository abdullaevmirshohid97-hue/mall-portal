"use client";
// Store interior photos (PRD F51): the store shows what the shop looks like
// inside. Same upload flow as product photos (one file per request, progress
// bar, 30 MB), plus each photo's review state: waiting, on the site, or sent
// back with the mall's reason.

import { useState, useTransition, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { MAX_UPLOAD_BYTES, imageUrl, pickWidth, srcSet } from "@/lib/images";
import { deleteStorePhotoAction, moveStorePhotoFirstAction } from "@/server/store-photo-actions";
import { Lightbox } from "@/components/media/Lightbox";

export type CabinetStorePhoto = {
  id: string;
  status: "pending" | "published" | "rejected";
  reviewNote: string | null;
  widths: number[];
  width: number;
  height: number;
};

/** XMLHttpRequest for the progress event (a 4K photo on shop Wi-Fi takes a while). */
function sendPhoto(file: File, onProgress: (part: number) => void): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/cabinet/photos");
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

const BADGE = {
  pending: "bg-warning-soft text-warning",
  published: "bg-success-soft text-success",
  rejected: "bg-danger-soft text-danger",
} as const;

type Progress = { done: number; total: number; part: number } | null;

export function StorePhotos({ photos, max, canEdit, underReview }: { photos: CabinetStorePhoto[]; max: number; canEdit: boolean; underReview: boolean }) {
  const t = useTranslations("storePhotos");
  const p = useTranslations("products");
  const router = useRouter();
  const [progress, setProgress] = useState<Progress>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);
  const [busy, startTransition] = useTransition();
  const free = max - photos.length;
  const errorText = (code: string) => (t.has(`errors.${code}`) ? t(`errors.${code}`) : p.has(`errors.${code}`) ? p(`errors.${code}`) : code);

  async function upload(files: File[]) {
    if (!files.length || progress) return;
    const failed: string[] = [];
    const take = files.slice(0, Math.max(free, 0));
    for (const f of files.slice(take.length)) failed.push(p("photos.failed", { file: f.name, error: errorText("photoLimit") }));
    setErrors([]);
    setProgress({ done: 0, total: take.length, part: 0 });
    for (const [i, file] of take.entries()) {
      if (file.size > MAX_UPLOAD_BYTES) {
        failed.push(p("photos.failed", { file: file.name, error: errorText("imageTooBig") }));
      } else {
        const r = await sendPhoto(file, (part) => setProgress({ done: i, total: take.length, part }));
        if (!r.ok) failed.push(p("photos.failed", { file: file.name, error: errorText(r.error ?? "unknown") }));
      }
      setProgress({ done: i + 1, total: take.length, part: 0 });
    }
    setErrors(failed);
    setProgress(null);
    router.refresh();
  }

  function act(action: () => Promise<{ ok: true } | { ok: false; error: string }>) {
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
    <section className="mx-auto max-w-5xl px-4 py-6 lg:px-6">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
        <span className="text-sm text-ink-3 tabular-nums">{p("photos.count", { n: photos.length, max })}</span>
      </div>
      <p className="mt-1 max-w-2xl text-sm text-ink-2">{t("intro")}</p>
      <p className="mt-1 text-xs text-ink-3">{p("photos.hint")}</p>
      {underReview && <p className="mt-3 rounded-[10px] bg-lapis-soft px-4 py-2.5 text-sm text-lapis">{t("reviewNotice")}</p>}
      {!canEdit && <p className="mt-3 rounded-[10px] bg-subtle px-4 py-2.5 text-sm text-ink-2">{t("readOnly")}</p>}

      {photos.length > 0 && (
        <ul className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {photos.map((ph, i) => (
            <li key={ph.id} className="overflow-hidden rounded-[10px] border border-line bg-surface">
              <button type="button" onClick={() => setViewing(i)} aria-label={`${p("viewPhoto")} ${i + 1}`} className="relative block aspect-[4/3] w-full cursor-zoom-in bg-subtle">
                {/* eslint-disable-next-line @next/next/no-img-element -- our own WebP sizes, see lib/images.ts */}
                <img
                  src={imageUrl(ph.id, pickWidth(ph.widths, 480))}
                  srcSet={srcSet(ph.id, ph.widths)}
                  sizes="(min-width: 1024px) 320px, (min-width: 640px) 45vw, 90vw"
                  alt=""
                  decoding="async"
                  className={`size-full object-cover ${ph.status === "rejected" ? "opacity-60 grayscale" : ""}`}
                />
                {i === 0 && <span className="absolute top-2 left-2 rounded-md bg-saffron px-1.5 py-0.5 text-xs font-bold text-saffron-ink">{t("first")}</span>}
                <span className={`absolute top-2 right-2 rounded-md px-1.5 py-0.5 text-xs font-bold ${BADGE[ph.status]}`}>{t(`status.${ph.status}`)}</span>
              </button>
              {ph.status === "rejected" && ph.reviewNote && (
                <p className="border-t border-line bg-danger-soft px-3 py-2 text-sm text-danger">
                  <b>{t("reason")}:</b> {ph.reviewNote}
                </p>
              )}
              <div className="flex items-center gap-1 px-3 py-2 text-xs">
                <span className="text-ink-3 tabular-nums">
                  {ph.width}×{ph.height}
                </span>
                {canEdit && (
                  <span className="ml-auto flex gap-1">
                    {i > 0 && ph.status !== "rejected" && (
                      <button type="button" disabled={busy} onClick={() => act(() => moveStorePhotoFirstAction(ph.id))} className="rounded px-1.5 py-1 font-semibold text-lapis hover:bg-lapis-soft">
                        {t("makeFirst")}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`${p("photos.remove")} ${i + 1}`}
                      onClick={() => window.confirm(p("photos.removeConfirm")) && act(() => deleteStorePhotoAction(ph.id))}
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

      {photos.length === 0 && !canEdit && <p className="mt-5 text-ink-3">{t("empty")}</p>}

      {canEdit && free > 0 && (
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
          className={`mt-5 flex cursor-pointer flex-col items-center gap-1 rounded-[10px] border-2 border-dashed px-4 py-8 text-center text-sm transition-colors ${
            over ? "border-lapis bg-lapis-soft" : "border-line-strong bg-canvas hover:border-lapis"
          } ${progress ? "pointer-events-none opacity-70" : ""}`}
        >
          <span className="btn btn-primary btn-sm pointer-events-none">+ {p("photos.add")}</span>
          <span className="text-ink-3">{p("photos.drop")}</span>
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
          <p className="mt-1 text-xs text-ink-2 tabular-nums">{p("photos.uploading", { done: progress.done, total: progress.total })}</p>
        </div>
      )}
      {errors.length > 0 && (
        <ul role="alert" className="mt-3 grid gap-1 rounded-[10px] bg-danger-soft px-4 py-3 text-sm text-danger">
          {errors.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      )}
      {viewing !== null && photos[viewing] && (
        <Lightbox
          photos={photos}
          start={viewing}
          title={t("title")}
          onClose={() => setViewing(null)}
          labels={{
            close: p("close"),
            prev: p("photoPrev"),
            next: p("photoNext"),
            zoomIn: p("zoomIn"),
            zoomOut: p("zoomOut"),
            counter: (n, total) => p("photoOf", { n, total }),
          }}
        />
      )}
    </section>
  );
}

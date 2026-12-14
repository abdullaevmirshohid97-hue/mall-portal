"use client";
// Store logo in the admin store form: preview, upload (raw body to the admin
// logo route), remove. The server checks the role, the bytes and audits; the
// page refreshes to show the new logo and completeness.
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

export function LogoField({ storeId, url, canEdit }: { storeId?: string; url: string | null; canEdit: boolean }) {
  const t = useTranslations("catalog.logo");
  const p = useTranslations("products.errors");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();

  const errorText = (code: string) => (t.has(`errors.${code}`) ? t(`errors.${code}`) : p.has(code) ? p(code) : p("unknown"));

  async function send(method: "POST" | "DELETE", body?: File) {
    if (!storeId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/stores/${storeId}/logo`, { method, body, headers: body ? { "Content-Type": "application/octet-stream" } : undefined });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) setError(errorText(data.error ?? "unknown"));
      else startTransition(() => router.refresh());
    } catch {
      setError(p("network"));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div>
      <p className="text-sm font-semibold">{t("title")}</p>
      <div className="mt-1.5 flex items-center gap-4">
        <span className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-[12px] border border-line bg-[repeating-conic-gradient(#0000000d_0_25%,transparent_0_50%)] bg-[length:12px_12px]">
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element -- our own /media WebP logo
            <img src={url} alt={t("preview")} className="size-full object-contain" />
          ) : (
            <span className="text-xs text-ink-3">—</span>
          )}
        </span>
        {!storeId ? (
          <p className="text-sm text-ink-3">{t("saveFirst")}</p>
        ) : canEdit ? (
          <div className="grid gap-1.5">
            <div className="flex flex-wrap gap-2">
              <label className={`btn btn-sm ${busy ? "pointer-events-none opacity-60" : "cursor-pointer"}`}>
                {busy ? t("uploading") : url ? t("replace") : t("upload")}
                <input
                  ref={input}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={busy}
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0];
                    if (file) void send("POST", file);
                  }}
                />
              </label>
              {url && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(t("removeConfirm"))) void send("DELETE");
                  }}
                >
                  {t("remove")}
                </button>
              )}
            </div>
            <p className="text-xs text-ink-3">{t("hint")}</p>
          </div>
        ) : null}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs font-semibold text-coral-ink">
          {error}
        </p>
      )}
    </div>
  );
}

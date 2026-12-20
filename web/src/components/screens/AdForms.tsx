"use client";
// Admin controls for screen ads and playlists (Stage 5 B): upload a picture or
// a video, edit an ad, build a playlist's play order and choose its screens.

import { useActionState, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Field, FormMessage, inputClass, useErrorText } from "@/components/admin/fields";
import { MAX_PLAYLIST_ITEMS } from "@/lib/ads";
import {
  createPlaylistAction,
  deleteAdAction,
  deletePlaylistAction,
  savePlaylistAction,
  setPlaylistScreensAction,
  updateAdAction,
  type AdFormState,
} from "@/server/ad-actions";

export function AdUpload() {
  const t = useTranslations("ads");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [orientation, setOrientation] = useState("portrait");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const errorText = (code: string) => (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.unknown"));

  async function send(file: File) {
    setBusy(true);
    setError(null);
    try {
      const q = new URLSearchParams({ name: file.name, orientation });
      const res = await fetch(`/api/admin/ads?${q}`, { method: "POST", body: file, headers: { "Content-Type": "application/octet-stream" } });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) setError(errorText(data.error ?? "unknown"));
      else startTransition(() => router.refresh());
    } catch {
      setError(errorText("network"));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm font-semibold">
          {t("videoOrientation")}
          <select value={orientation} onChange={(e) => setOrientation(e.target.value)} className={`${inputClass} mt-0 w-auto`} disabled={busy}>
            <option value="portrait">{t("orientation.portrait")}</option>
            <option value="landscape">{t("orientation.landscape")}</option>
          </select>
        </label>
        <label className={`btn btn-primary ${busy ? "pointer-events-none opacity-60" : "cursor-pointer"}`}>
          {busy ? t("uploading") : t("upload")}
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
            className="sr-only"
            disabled={busy}
            data-ad-upload
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              if (file) void send(file);
            }}
          />
        </label>
      </div>
      <p className="text-xs text-ink-3">{t("uploadHint")}</p>
      {error && (
        <p role="alert" className="rounded-xl bg-coral/10 px-4 py-3 text-sm font-semibold text-coral-ink">
          {error}
        </p>
      )}
    </div>
  );
}

export type StoreOption = { id: string; text: string };
type AdValues = { title?: string; orientation?: string; durationS?: string; storeId?: string; from?: string; to?: string };

export function AdForm({ id, kind, stores, initial }: { id: string; kind: "image" | "video"; stores: StoreOption[]; initial: AdValues }) {
  const t = useTranslations("ads");
  const errorText = useErrorText();
  const [state, action, pending] = useActionState<AdFormState, FormData>(updateAdAction, { attempt: 0 });
  const v: AdValues = (state.values as AdValues | undefined) ?? initial;
  const e = state.errors ?? {};
  return (
    <form action={action} key={state.attempt} className="grid gap-4" noValidate>
      <FormMessage saved={state.saved} errors={state.errors} savedText={t("saved")} />
      <input type="hidden" name="id" value={id} />
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
        <Field name={`title-${id}`} label={t("field.title")} error={errorText(e.title)}>
          {(p) => <input {...p} name="title" defaultValue={v.title ?? ""} maxLength={120} className={inputClass} />}
        </Field>
        <Field name={`store-${id}`} label={t("field.store")} hint={t("field.storeHint")} error={errorText(e.storeId)}>
          {(p) => (
            <select {...p} name="storeId" defaultValue={v.storeId ?? ""} className={inputClass}>
              <option value="">{t("field.noStore")}</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.text}
                </option>
              ))}
            </select>
          )}
        </Field>
        {kind === "video" ? (
          <Field name={`orientation-${id}`} label={t("field.orientation")} error={errorText(e.orientation)}>
            {(p) => (
              <select {...p} name="orientation" defaultValue={v.orientation ?? "portrait"} className={inputClass}>
                <option value="portrait">{t("orientation.portrait")}</option>
                <option value="landscape">{t("orientation.landscape")}</option>
              </select>
            )}
          </Field>
        ) : (
          <>
            <input type="hidden" name="orientation" value={v.orientation ?? "portrait"} />
            <Field name={`duration-${id}`} label={t("field.duration")} hint={t("field.durationHint")} error={errorText(e.durationS)}>
              {(p) => <input {...p} name="durationS" type="number" min={3} max={120} defaultValue={v.durationS ?? "10"} className={inputClass} />}
            </Field>
          </>
        )}
        {kind === "video" && <input type="hidden" name="durationS" value={v.durationS ?? "10"} />}
        <div className="grid grid-cols-2 gap-3">
          <Field name={`from-${id}`} label={t("field.from")} error={errorText(e.from)}>
            {(p) => <input {...p} name="from" type="date" defaultValue={v.from ?? ""} className={inputClass} />}
          </Field>
          <Field name={`to-${id}`} label={t("field.to")} error={errorText(e.to)}>
            {(p) => <input {...p} name="to" type="date" defaultValue={v.to ?? ""} className={inputClass} />}
          </Field>
        </div>
        <p className="text-xs text-ink-3 sm:col-span-2">{t("field.datesHint")}</p>
        <div className="flex justify-end sm:col-span-2">
          <button type="submit" className="btn btn-primary">
            {t("save")}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

export function DeleteAdButton({ id, used }: { id: string; used: number }) {
  const t = useTranslations("ads");
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        className="btn btn-sm"
        disabled={busy}
        onClick={() => {
          if (!window.confirm(used ? t("deleteUsedConfirm", { n: used }) : t("deleteConfirm"))) return;
          start(async () => {
            const r = await deleteAdAction(id);
            setError(r.ok ? null : (r.error ?? "unknown"));
          });
        }}
      >
        {t("delete")}
      </button>
      {error && <span className="text-xs text-danger">{error}</span>}
    </span>
  );
}

export function PlaylistCreateForm() {
  const t = useTranslations("ads");
  const errorText = useErrorText();
  const [state, action, pending] = useActionState<AdFormState, FormData>(createPlaylistAction, { attempt: 0 });
  const e = state.errors ?? {};
  return (
    <form action={action} key={state.attempt} className="grid gap-3" noValidate>
      <FormMessage saved={state.saved} errors={state.errors} savedText={t("playlistCreated")} />
      <fieldset disabled={pending} className="flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-1">
          <Field name="playlist-name" label={t("field.playlistName")} hint={t("field.playlistNameHint")} error={errorText(e.name)}>
            {(p) => <input {...p} name="name" defaultValue={(state.values?.name as string | undefined) ?? ""} maxLength={80} className={inputClass} />}
          </Field>
        </div>
        <button type="submit" className="btn btn-primary mb-[1.3rem]">
          {t("createPlaylist")}
        </button>
      </fieldset>
    </form>
  );
}

export type AdOption = { id: string; title: string; kind: "image" | "video"; url: string; orientation: "portrait" | "landscape"; phase: string; durationS: number };
export type ScreenOption = { id: string; name: string; orientation: "portrait" | "landscape"; active: boolean; otherPlaylist: boolean };

/** The play order (add, move, remove) and the name; saved together. */
export function PlaylistEditor({ id, name, adIds, ads, canEdit }: { id: string; name: string; adIds: string[]; ads: AdOption[]; canEdit: boolean }) {
  const t = useTranslations("ads");
  const byId = useMemo(() => new Map(ads.map((a) => [a.id, a])), [ads]);
  const [title, setTitle] = useState(name);
  const [order, setOrder] = useState(() => adIds.filter((a) => byId.has(a)));
  const [pick, setPick] = useState("");
  const [busy, start] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const errorText = useErrorText();
  const move = (i: number, d: -1 | 1) =>
    setOrder((o) => {
      const n = [...o];
      [n[i], n[i + d]] = [n[i + d], n[i]];
      return n;
    });
  const total = order.reduce((s, a) => s + (byId.get(a)?.kind === "image" ? (byId.get(a)?.durationS ?? 0) : 0), 0);
  return (
    <div className="grid gap-4">
      <label className="grid gap-1 text-sm font-semibold">
        {t("field.playlistName")}
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} disabled={!canEdit} className={inputClass} />
      </label>
      <ol className="grid gap-2" data-playlist-order>
        {order.map((adId, i) => {
          const ad = byId.get(adId)!;
          return (
            <li key={`${adId}-${i}`} className="flex items-center gap-3 rounded-[10px] border border-line bg-surface p-2" data-ad={adId}>
              <span className="w-6 text-right text-sm text-ink-3 tabular-nums">{i + 1}</span>
              <Thumb ad={ad} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{ad.title}</span>
                <span className="text-xs text-ink-2">
                  {t(`kind.${ad.kind}`)} · {t(`orientation.${ad.orientation}`)} · {ad.kind === "image" ? t("seconds", { n: ad.durationS }) : t("toEnd")} · {t(`phase.${ad.phase}`)}
                </span>
              </span>
              {canEdit && (
                <span className="flex gap-1">
                  <button type="button" className="btn btn-sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t("up")}>
                    ↑
                  </button>
                  <button type="button" className="btn btn-sm" disabled={i === order.length - 1} onClick={() => move(i, 1)} aria-label={t("down")}>
                    ↓
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => setOrder((o) => o.filter((_, k) => k !== i))} aria-label={t("remove")}>
                    ✕
                  </button>
                </span>
              )}
            </li>
          );
        })}
        {order.length === 0 && <li className="rounded-[10px] border border-dashed border-line p-4 text-sm text-ink-2">{t("playlistEmpty")}</li>}
      </ol>
      <p className="text-sm text-ink-2 tabular-nums">{t("playlistTotal", { n: order.length, s: total })}</p>
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <select value={pick} onChange={(e) => setPick(e.target.value)} className={`${inputClass} mt-0 w-auto max-w-full flex-1`} aria-label={t("addAd")} data-ad-pick>
            <option value="">{t("chooseAd")}</option>
            {ads.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title} · {t(`orientation.${a.orientation}`)} · {t(`phase.${a.phase}`)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!pick || order.length >= MAX_PLAYLIST_ITEMS}
            onClick={() => {
              setOrder((o) => [...o, pick]);
              setPick("");
            }}
          >
            {t("addAd")}
          </button>
          <span className="flex-1" />
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            data-save-playlist
            onClick={() =>
              start(async () => {
                const r = await savePlaylistAction(id, title, order);
                setMessage(r.ok ? { ok: true, text: t("saved") } : { ok: false, text: errorText(r.error) ?? "" });
              })
            }
          >
            {t("save")}
          </button>
        </div>
      )}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`rounded-xl px-4 py-3 text-sm font-semibold ${message.ok ? "bg-mint/15 text-ink" : "bg-coral/10 text-coral-ink"}`}>
          {message.ok ? "✓ " : ""}
          {message.text}
        </p>
      )}
    </div>
  );
}

/** Which screens play this playlist (the screen group). */
export function PlaylistScreens({ id, screens, initial, mismatch, canEdit }: { id: string; screens: ScreenOption[]; initial: string[]; mismatch: Record<string, number>; canEdit: boolean }) {
  const t = useTranslations("ads");
  const [chosen, setChosen] = useState(() => new Set(initial));
  const [busy, start] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const errorText = useErrorText();
  if (!screens.length) return <p className="text-sm text-ink-2">{t("noScreens")}</p>;
  return (
    <div className="grid gap-3">
      <ul className="grid gap-2 sm:grid-cols-2">
        {screens.map((s) => (
          <li key={s.id}>
            <label className="flex items-start gap-3 rounded-[10px] border border-line bg-surface p-3 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4"
                checked={chosen.has(s.id)}
                disabled={!canEdit}
                data-screen-check={s.id}
                onChange={(e) => {
                  const on = e.target.checked;
                  setChosen((c) => {
                    const n = new Set(c);
                    if (on) n.add(s.id);
                    else n.delete(s.id);
                    return n;
                  });
                }}
              />
              <span>
                <span className="font-semibold">{s.name}</span>
                <span className="block text-xs text-ink-2">
                  {t(`orientation.${s.orientation}`)}
                  {!s.active && ` · ${t("screenOff")}`}
                  {s.otherPlaylist && !chosen.has(s.id) && ` · ${t("otherPlaylist")}`}
                  {chosen.has(s.id) && mismatch[s.orientation] ? ` · ${t("mismatch", { n: mismatch[s.orientation] })}` : ""}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {canEdit && (
        <div className="flex justify-end">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            data-save-screens
            onClick={() =>
              start(async () => {
                const r = await setPlaylistScreensAction(id, [...chosen]);
                setMessage(r.ok ? { ok: true, text: t("screensSaved") } : { ok: false, text: errorText(r.error) ?? "" });
              })
            }
          >
            {t("saveScreens")}
          </button>
        </div>
      )}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`rounded-xl px-4 py-3 text-sm font-semibold ${message.ok ? "bg-mint/15 text-ink" : "bg-coral/10 text-coral-ink"}`}>
          {message.ok ? "✓ " : ""}
          {message.text}
        </p>
      )}
    </div>
  );
}

export function DeletePlaylistButton({ id, listHref }: { id: string; listHref: string }) {
  const t = useTranslations("ads");
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <button
      type="button"
      className="btn btn-sm"
      disabled={busy}
      onClick={() => {
        if (!window.confirm(t("deletePlaylistConfirm"))) return;
        start(async () => {
          const r = await deletePlaylistAction(id);
          if (r.ok) router.push(listHref);
        });
      }}
    >
      {t("deletePlaylist")}
    </button>
  );
}

export function Thumb({ ad }: { ad: Pick<AdOption, "kind" | "url" | "orientation" | "title"> }) {
  const box = ad.orientation === "portrait" ? "h-16 w-9" : "h-9 w-16";
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden rounded-md bg-black ${box}`}>
      {ad.kind === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element -- our own /media ad file
        <img src={ad.url} alt="" className="size-full object-contain" loading="lazy" />
      ) : (
        <video src={`${ad.url}#t=0.5`} muted preload="metadata" className="size-full object-contain" />
      )}
    </span>
  );
}

"use server";
// Form actions for screen ads and playlists (Stage 5 B). Each reads the staff
// session; the ads service checks the "screens" section and audits.
import { refresh } from "next/cache";
import { getTranslations } from "next-intl/server";
import type { FieldErrors } from "@/lib/catalog";
import * as ads from "./ads";
import { getStaffSession } from "./auth";

export type AdFormState = { errors?: FieldErrors; saved?: boolean; values?: Record<string, unknown>; attempt: number };
type Simple = { ok: boolean; error?: string; id?: string };

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : undefined;
};

async function staff() {
  const s = await getStaffSession("admin");
  return s ? { userId: s.userId, access: s.access } : null;
}

const simple = (r: ads.AdResult): Simple => {
  if (r.ok) refresh();
  return r.ok ? { ok: true, id: r.id } : { ok: false, error: Object.values(r.errors)[0] ?? "unknown" };
};

export async function updateAdAction(prev: AdFormState, fd: FormData): Promise<AdFormState> {
  const a = await staff();
  if (!a) return { errors: { _form: "unauthorized" }, attempt: prev.attempt + 1 };
  const values = {
    title: str(fd, "title") ?? "",
    orientation: str(fd, "orientation") ?? "",
    durationS: str(fd, "durationS") ?? "",
    storeId: str(fd, "storeId") ?? "",
    from: str(fd, "from") ?? "",
    to: str(fd, "to") ?? "",
  };
  const r = await ads.updateAd(a, str(fd, "id"), values);
  if (!r.ok) return { errors: r.errors, values, attempt: prev.attempt + 1 };
  refresh();
  return { saved: true, attempt: prev.attempt + 1 };
}

export async function setAdActiveAction(id: unknown, active: boolean): Promise<Simple> {
  const a = await staff();
  if (!a) return { ok: false, error: "unauthorized" };
  return simple(await ads.setAdActive(a, id, active === true));
}

export async function deleteAdAction(id: unknown): Promise<Simple> {
  const a = await staff();
  if (!a) return { ok: false, error: "unauthorized" };
  return simple(await ads.deleteAd(a, id));
}

export async function createPlaylistAction(prev: AdFormState, fd: FormData): Promise<AdFormState> {
  const a = await staff();
  if (!a) return { errors: { _form: "unauthorized" }, attempt: prev.attempt + 1 };
  const values = { name: str(fd, "name") ?? "" };
  const r = await ads.createPlaylist(a, values);
  if (!r.ok) return { errors: r.errors, values, attempt: prev.attempt + 1 };
  refresh();
  return { saved: true, attempt: prev.attempt + 1 };
}

/** `payload`: { name, background, backgroundAdId, slots } (checked by the service). */
export async function savePlaylistAction(id: unknown, payload: unknown): Promise<Simple> {
  const a = await staff();
  if (!a) return { ok: false, error: "unauthorized" };
  return simple(await ads.savePlaylist(a, id, payload));
}

export async function duplicatePlaylistAction(id: unknown): Promise<Simple> {
  const a = await staff();
  if (!a) return { ok: false, error: "unauthorized" };
  const t = await getTranslations("ads");
  return simple(await ads.duplicatePlaylist(a, id, t("copySuffix")));
}

export async function setPlaylistScreensAction(id: unknown, screenIds: unknown): Promise<Simple> {
  const a = await staff();
  if (!a) return { ok: false, error: "unauthorized" };
  return simple(await ads.setPlaylistScreens(a, id, screenIds));
}

export async function deletePlaylistAction(id: unknown): Promise<Simple> {
  const a = await staff();
  if (!a) return { ok: false, error: "unauthorized" };
  return simple(await ads.deletePlaylist(a, id));
}

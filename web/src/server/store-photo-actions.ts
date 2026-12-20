"use server";
// Cabinet actions for store interior photos (F51). Thin: who is asking comes
// from getTenant() (session + membership + permissions from the DB); the
// service checks the permission and audits. Upload is a route handler
// (app/api/cabinet/photos) because of the 30 MB body.
import { refresh } from "next/cache";
import type { SmallResult } from "./product-actions";
import { deleteStorePhoto, moveStorePhotoFirst, photoActor, type PhotoResult } from "./store-photos";
import { getTenant } from "./tenant";

async function run(work: (a: NonNullable<ReturnType<typeof photoActor>>) => Promise<PhotoResult>): Promise<SmallResult> {
  const t = await getTenant();
  const a = t && photoActor(t);
  if (!a) return { ok: false, error: "unauthorized" };
  const r = await work(a);
  if (r.ok) refresh();
  return r.ok ? { ok: true } : { ok: false, error: Object.values(r.errors)[0] ?? "unknown" };
}

export async function deleteStorePhotoAction(photoId: unknown): Promise<SmallResult> {
  return run((a) => deleteStorePhoto(a, photoId));
}

export async function moveStorePhotoFirstAction(photoId: unknown): Promise<SmallResult> {
  return run((a) => moveStorePhotoFirst(a, photoId));
}

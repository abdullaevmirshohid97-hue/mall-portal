import "server-only";
// Ads and playlists for screens (Stage 5 B; PRD F34, F36).
//   staff with the "screens" section: view lists; edit uploads ads, builds
//   playlists and chooses which screens play them (the screen group);
//   device: reads only its own playlist (RLS, app.screen_id) as a "feed".
import { createHash, randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import {
  AD_DURATION,
  AD_IMAGE_LONG_SIDE,
  AD_IMAGE_MIN_LONG_SIDE,
  adFileName,
  adMediaUrl,
  adPhase,
  MAX_AD_IMAGE_BYTES,
  MAX_AD_VIDEO_BYTES,
  orientationOf,
  parseAdInput,
  parsePlaylistInput,
  parseSleepHours,
  sniffVideo,
  type AdKind,
  type AdPhase,
  type Backdrop,
  type Feed,
  type FeedItem,
  type PlaylistSlot,
} from "@/lib/ads";
import { pickText, type FieldErrors, type LocalizedText, type TextLocale } from "@/lib/catalog";
import { canScreens } from "@/lib/permissions";
import { ORIENTATIONS, type Orientation } from "@/lib/screens";
import type { Actor } from "./catalog";
import { withDbContext, withScreenDb } from "./db";
import { inspectImage, mediaQueueLength, removeAdFile, writeAdImage, writeAdVideo } from "./media";
import { getPublicMap } from "./public-map";
import type { DeviceScreen } from "./screens";

export type AdResult = { ok: true; id: string } | { ok: false; errors: FieldErrors };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const fail = (errors: FieldErrors): AdResult => ({ ok: false, errors });
const FORBIDDEN = fail({ _form: "forbidden" });
const NOT_FOUND = fail({ _form: "notFound" });
const staffCtx = (a: Actor) => ({ userId: a.userId, storeIds: [], isMallStaff: true });
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
/** Busy image workers: refuse instead of queueing many big pictures. */
const MAX_QUEUE = 4;

type Tx = Parameters<Parameters<typeof withDbContext>[1]>[0];

async function audit(tx: Tx, actorId: string, action: string, entity: "ad" | "playlist", entityId: string, before: unknown, after: unknown) {
  await tx.auditLog.createMany({
    data: [
      {
        actorId,
        actorKind: "staff",
        action,
        entity,
        entityId,
        storeId: null,
        before: before === null ? Prisma.DbNull : json(before),
        after: after === null ? Prisma.DbNull : json(after),
      },
    ],
  });
}

// -------------------------------------------------------------------- ads

export type AdRecord = {
  id: string;
  title: string;
  kind: AdKind;
  url: string;
  bytes: number;
  orientation: Orientation;
  durationS: number;
  storeId: string | null;
  storeName: LocalizedText | null;
  startsAt: Date | null;
  endsAt: Date | null;
  active: boolean;
  phase: AdPhase;
  /** Playlists that hold this ad. */
  playlists: number;
};

export async function listAds(a: Actor, now = new Date()): Promise<AdRecord[] | null> {
  if (!canScreens(a.access, "view")) return null;
  const rows = await withDbContext(staffCtx(a), (tx) =>
    tx.adItem.findMany({
      orderBy: { createdAt: "desc" },
      include: { store: { select: { name: true } }, items: { select: { playlistId: true } } },
    }),
  );
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    kind: r.mediaKind as AdKind,
    url: adMediaUrl(r.mediaFile),
    bytes: r.mediaBytes,
    orientation: r.orientation as Orientation,
    durationS: r.durationS,
    storeId: r.storeId,
    storeName: (r.store?.name as LocalizedText | undefined) ?? null,
    startsAt: r.startsAt,
    endsAt: r.endsAt,
    active: r.active,
    phase: adPhase(r, now),
    playlists: new Set(r.items.map((i) => i.playlistId)).size,
  }));
}

/** A title from the uploaded file's name: "summer-sale_v2.mp4" -> "summer-sale v2". */
function titleFrom(name: unknown): string {
  const base = typeof name === "string" ? name.replace(/\.[A-Za-z0-9]{2,5}$/, "").replace(/[_]+/g, " ").trim() : "";
  return (base || "Reklama").slice(0, 120);
}

/**
 * Stores an uploaded picture or video as a new ad. The bytes decide what it is:
 * a known video container, else a picture sharp can read; anything else is refused.
 * A picture's orientation comes from its pixels; a video's from the form.
 */
export async function uploadAd(a: Actor, buffer: Buffer, meta: { name?: unknown; orientation?: unknown }): Promise<AdResult> {
  if (!canScreens(a.access, "edit")) return FORBIDDEN;
  const id = randomUUID();
  const video = sniffVideo(buffer);
  let kind: AdKind;
  let file: string;
  let bytes: number;
  let orientation: Orientation;
  if (video) {
    if (buffer.byteLength > MAX_AD_VIDEO_BYTES) return fail({ file: "videoTooBig" });
    kind = "video";
    file = adFileName(id, video);
    orientation = (ORIENTATIONS as readonly unknown[]).includes(meta.orientation) ? (meta.orientation as Orientation) : "portrait";
    await writeAdVideo(file, buffer);
    bytes = buffer.byteLength;
  } else {
    const checked = await inspectImage(buffer, { maxBytes: MAX_AD_IMAGE_BYTES, minLongSide: AD_IMAGE_MIN_LONG_SIDE });
    if (!checked.ok) return fail({ file: checked.error === "imageFormat" || checked.error === "imageBroken" ? "mediaFormat" : checked.error });
    if (mediaQueueLength() >= MAX_QUEUE) return fail({ file: "imageBusy" });
    kind = "image";
    file = adFileName(id, "webp");
    orientation = orientationOf(checked.image.width, checked.image.height);
    bytes = await writeAdImage(file, buffer, AD_IMAGE_LONG_SIDE);
  }
  const data = { id, title: titleFrom(meta.name), mediaKind: kind, mediaFile: file, mediaBytes: bytes, orientation, durationS: AD_DURATION.default, createdById: a.userId };
  try {
    await withDbContext(staffCtx(a), async (tx) => {
      await tx.adItem.create({ data, select: { id: true } });
      await audit(tx, a.userId, "ad.upload", "ad", id, null, { title: data.title, kind, orientation, bytes });
    });
  } catch (error) {
    await removeAdFile(file);
    throw error;
  }
  return { ok: true, id };
}

export async function updateAd(a: Actor, id: unknown, raw: unknown): Promise<AdResult> {
  if (!canScreens(a.access, "edit")) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  const parsed = parseAdInput(raw);
  if (!parsed.ok) return fail(parsed.errors);
  const v = parsed.value;
  return withDbContext(staffCtx(a), async (tx) => {
    const before = await tx.adItem.findUnique({
      where: { id },
      select: { title: true, mediaKind: true, orientation: true, durationS: true, storeId: true, startsAt: true, endsAt: true },
    });
    if (!before) return NOT_FOUND;
    if (v.storeId && !(await tx.store.count({ where: { id: v.storeId } }))) return fail({ storeId: "invalid" });
    // A picture's shape is its pixels: only a video's orientation is the admin's word.
    const orientation = before.mediaKind === "video" ? v.orientation : before.orientation;
    const data = { title: v.title, orientation, durationS: v.durationS, storeId: v.storeId, startsAt: v.startsAt, endsAt: v.endsAt };
    await tx.adItem.update({ where: { id }, data, select: { id: true } });
    await audit(tx, a.userId, "ad.update", "ad", id, before, data);
    return { ok: true as const, id };
  });
}

export async function setAdActive(a: Actor, id: unknown, active: boolean): Promise<AdResult> {
  if (!canScreens(a.access, "edit")) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  return withDbContext(staffCtx(a), async (tx) => {
    const ad = await tx.adItem.findUnique({ where: { id }, select: { active: true } });
    if (!ad) return NOT_FOUND;
    await tx.adItem.update({ where: { id }, data: { active }, select: { id: true } });
    await audit(tx, a.userId, active ? "ad.on" : "ad.off", "ad", id, { active: ad.active }, { active });
    return { ok: true as const, id };
  });
}

/** Deletes the ad, takes it out of every playlist, then removes its file. */
export async function deleteAd(a: Actor, id: unknown): Promise<AdResult> {
  if (!canScreens(a.access, "edit")) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  const file = await withDbContext(staffCtx(a), async (tx) => {
    const ad = await tx.adItem.findUnique({ where: { id }, select: { title: true, mediaFile: true } });
    if (!ad) return null;
    await tx.adItem.delete({ where: { id }, select: { id: true } });
    await audit(tx, a.userId, "ad.delete", "ad", id, ad, null);
    return ad.mediaFile;
  });
  if (!file) return NOT_FOUND;
  await removeAdFile(file);
  return { ok: true, id };
}

// -------------------------------------------------------------- playlists

export type PlaylistSummary = { id: string; name: string; items: number; screens: { id: string; name: string }[]; updatedAt: Date };

export async function listPlaylists(a: Actor): Promise<PlaylistSummary[] | null> {
  if (!canScreens(a.access, "view")) return null;
  const rows = await withDbContext(staffCtx(a), (tx) =>
    tx.playlist.findMany({
      orderBy: { createdAt: "asc" },
      include: { _count: { select: { items: true } }, screens: { select: { id: true, name: true }, orderBy: { name: "asc" } } },
    }),
  );
  return rows.map((r) => ({ id: r.id, name: r.name, items: r._count.items, screens: r.screens, updatedAt: r.updatedAt }));
}

export type PlaylistDetail = {
  id: string;
  name: string;
  /** The slots in play order. */
  slots: PlaylistSlot[];
  background: string;
  backgroundAdId: string | null;
  /** Every screen of the mall and whether it plays this playlist. */
  screens: { id: string; name: string; orientation: Orientation; active: boolean; playlistId: string | null }[];
};

export async function getPlaylist(a: Actor, id: unknown): Promise<PlaylistDetail | null> {
  if (!canScreens(a.access, "view") || !isId(id)) return null;
  return withDbContext(staffCtx(a), async (tx) => {
    const p = await tx.playlist.findUnique({ where: { id }, include: { items: { orderBy: { position: "asc" } } } });
    if (!p) return null;
    const screens = await tx.screen.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], select: { id: true, name: true, orientation: true, active: true, playlistId: true } });
    return {
      id: p.id,
      name: p.name,
      slots: p.items.map(slotOf),
      background: p.background,
      backgroundAdId: p.backgroundAdId,
      screens: screens.map((s) => ({ ...s, orientation: s.orientation as Orientation })),
    };
  });
}

type SlotRow = { adItemId: string; durationS: number | null; fromMinute: number | null; toMinute: number | null; days: number };
const slotOf = (i: SlotRow): PlaylistSlot => ({ adId: i.adItemId, durationS: i.durationS, fromMin: i.fromMinute, toMin: i.toMinute, days: i.days });
const slotRow = (playlistId: string, s: PlaylistSlot, position: number) => ({
  playlistId,
  adItemId: s.adId,
  position,
  durationS: s.durationS,
  fromMinute: s.fromMin,
  toMinute: s.toMin,
  days: s.days,
});

export async function createPlaylist(a: Actor, raw: unknown): Promise<AdResult> {
  if (!canScreens(a.access, "edit")) return FORBIDDEN;
  const parsed = parsePlaylistInput(raw);
  if (!parsed.ok) return fail(parsed.errors);
  return withDbContext(staffCtx(a), async (tx) => {
    const row = await tx.playlist.create({ data: { name: parsed.value.name, createdById: a.userId }, select: { id: true } });
    await audit(tx, a.userId, "playlist.create", "playlist", row.id, null, { name: parsed.value.name });
    return { ok: true as const, id: row.id };
  });
}

/** Saves the name, background and the whole play order at once (replaces the old order). */
export async function savePlaylist(a: Actor, id: unknown, raw: unknown): Promise<AdResult> {
  if (!canScreens(a.access, "edit")) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  const parsed = parsePlaylistInput(raw);
  if (!parsed.ok) return fail(parsed.errors);
  const { name, slots, background, backgroundAdId } = parsed.value;
  return withDbContext(staffCtx(a), async (tx) => {
    const before = await tx.playlist.findUnique({ where: { id }, include: { items: { orderBy: { position: "asc" } } } });
    if (!before) return NOT_FOUND;
    const distinct = [...new Set(slots.map((s) => s.adId))];
    if (distinct.length && (await tx.adItem.count({ where: { id: { in: distinct } } })) !== distinct.length) return fail({ slots: "invalid" });
    if (backgroundAdId && !(await tx.adItem.count({ where: { id: backgroundAdId } }))) return fail({ backgroundAdId: "invalid" });
    await tx.playlist.update({ where: { id }, data: { name, background, backgroundAdId }, select: { id: true } });
    await tx.playlistItem.deleteMany({ where: { playlistId: id } });
    if (slots.length) await tx.playlistItem.createMany({ data: slots.map((s, position) => slotRow(id, s, position)) });
    await audit(
      tx,
      a.userId,
      "playlist.update",
      "playlist",
      id,
      { name: before.name, background: before.background, backgroundAdId: before.backgroundAdId, slots: before.items.map(slotOf) },
      { name, background, backgroundAdId, slots },
    );
    return { ok: true as const, id };
  });
}

/**
 * A ready template for another screen group: the same slots and background
 * under a new name ("… (copy)"), with no screens yet.
 */
export async function duplicatePlaylist(a: Actor, id: unknown, suffix: string): Promise<AdResult> {
  if (!canScreens(a.access, "edit")) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  return withDbContext(staffCtx(a), async (tx) => {
    const p = await tx.playlist.findUnique({ where: { id }, include: { items: { orderBy: { position: "asc" } } } });
    if (!p) return NOT_FOUND;
    const tail = ` (${suffix.trim().slice(0, 20)})`;
    const name = p.name.slice(0, 80 - tail.length).trimEnd() + tail;
    const row = await tx.playlist.create({
      data: { name, background: p.background, backgroundAdId: p.backgroundAdId, createdById: a.userId },
      select: { id: true },
    });
    if (p.items.length) await tx.playlistItem.createMany({ data: p.items.map((i, position) => slotRow(row.id, slotOf(i), position)) });
    await audit(tx, a.userId, "playlist.duplicate", "playlist", row.id, null, { from: id, name });
    return { ok: true as const, id: row.id };
  });
}

/**
 * The screen group: exactly `screenIds` play this playlist afterwards. A screen
 * that played another playlist moves here; a screen taken out plays nothing.
 */
export async function setPlaylistScreens(a: Actor, id: unknown, screenIds: unknown): Promise<AdResult> {
  if (!canScreens(a.access, "edit")) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  if (!Array.isArray(screenIds) || screenIds.length > 500 || !screenIds.every(isId)) return fail({ screens: "invalid" });
  const wanted = [...new Set(screenIds.map((s) => s.toLowerCase()))];
  return withDbContext(staffCtx(a), async (tx) => {
    if (!(await tx.playlist.count({ where: { id } }))) return NOT_FOUND;
    if ((await tx.screen.count({ where: { id: { in: wanted } } })) !== wanted.length) return fail({ screens: "invalid" });
    const before = (await tx.screen.findMany({ where: { playlistId: id }, select: { id: true } })).map((s) => s.id);
    await tx.screen.updateMany({ where: { playlistId: id, id: { notIn: wanted } }, data: { playlistId: null } });
    if (wanted.length) await tx.screen.updateMany({ where: { id: { in: wanted } }, data: { playlistId: id } });
    await audit(tx, a.userId, "playlist.screens", "playlist", id, { screens: before }, { screens: wanted });
    return { ok: true as const, id };
  });
}

/** Screens that played it play nothing until they get another playlist. */
export async function deletePlaylist(a: Actor, id: unknown): Promise<AdResult> {
  if (!canScreens(a.access, "edit")) return FORBIDDEN;
  if (!isId(id)) return NOT_FOUND;
  return withDbContext(staffCtx(a), async (tx) => {
    const p = await tx.playlist.findUnique({ where: { id }, select: { name: true } });
    if (!p) return NOT_FOUND;
    await tx.playlist.delete({ where: { id }, select: { id: true } });
    await audit(tx, a.userId, "playlist.delete", "playlist", id, p, null);
    return { ok: true as const, id };
  });
}

// ----------------------------------------------------------------- device

/** Store id -> floor name, from the published map (where the store's zone is). */
async function storeFloors(locale: TextLocale): Promise<Map<string, string>> {
  const map = await getPublicMap();
  const floors = new Map<string, string>();
  for (const f of map?.doc.floors ?? []) {
    for (const z of f.zones) if (z.storeId && !floors.has(z.storeId)) floors.set(z.storeId, pickText(f.name, locale));
  }
  return floors;
}

/**
 * What a paired screen plays: its playlist in order, only switched-on ads for
 * its orientation that have not ended (an ad that starts later is included: the
 * device starts it on time, even offline). RLS shows the device nothing else.
 */
export async function deviceFeed(screen: DeviceScreen, locale: TextLocale, now = new Date()): Promise<Feed> {
  const { rows, playlist } = await withScreenDb(screen.id, async (tx) => {
    const s = await tx.screen.findUnique({ where: { id: screen.id }, select: { playlistId: true } });
    if (!s?.playlistId) return { rows: [], playlist: null };
    const playlist = await tx.playlist.findUnique({
      where: { id: s.playlistId },
      select: { background: true, backgroundAd: { select: { mediaKind: true, mediaFile: true, active: true, startsAt: true, endsAt: true } } },
    });
    const rows = await tx.playlistItem.findMany({
      where: { playlistId: s.playlistId },
      orderBy: { position: "asc" },
      include: { adItem: { include: { store: { select: { name: true, unit: true } } } } },
    });
    return { rows, playlist };
  });
  const floors = rows.some((r) => r.adItem.storeId) ? await storeFloors(locale) : new Map<string, string>();
  const items: FeedItem[] = rows
    .filter((r) => r.adItem.orientation === screen.orientation && adPhase(r.adItem, now) !== "off" && adPhase(r.adItem, now) !== "ended")
    .map((r) => {
      const ad = r.adItem;
      return {
        key: r.id,
        adId: ad.id,
        kind: ad.mediaKind as AdKind,
        url: adMediaUrl(ad.mediaFile),
        durationS: r.durationS ?? ad.durationS,
        fromMin: r.fromMinute,
        toMin: r.toMinute,
        days: r.days,
        startsAt: ad.startsAt?.toISOString() ?? null,
        endsAt: ad.endsAt?.toISOString() ?? null,
        // RLS shows the device only published stores: a draft store gives no caption.
        caption: ad.store && ad.storeId ? { store: pickText(ad.store.name, locale), unit: ad.store.unit, floor: floors.get(ad.storeId) ?? null } : null,
      };
    });
  // The background ad fills the screen whatever its shape; a switched-off or
  // ended one is left out (it has no window of its own, so it is checked here).
  const bg = playlist?.backgroundAd;
  const backdrop: Backdrop | null = bg && adPhase(bg, now) === "running" ? { kind: bg.mediaKind as AdKind, url: adMediaUrl(bg.mediaFile) } : null;
  const background = playlist?.background ?? "#000000";
  const sleep = parseSleepHours(process.env.SCREEN_SLEEP_HOURS);
  const version = createHash("sha256").update(JSON.stringify({ items, background, backdrop, sleep })).digest("hex").slice(0, 16);
  return { version, items, background, backdrop, sleep };
}

/** Stores an ad can name (any status: an ad may be prepared before the store opens). */
export async function adStoreOptions(a: Actor): Promise<{ id: string; name: LocalizedText; unit: string | null }[]> {
  if (!canScreens(a.access, "view")) return [];
  const rows = await withDbContext(staffCtx(a), (tx) => tx.store.findMany({ select: { id: true, name: true, unit: true } }));
  return rows.map((r) => ({ id: r.id, name: r.name as LocalizedText, unit: r.unit }));
}

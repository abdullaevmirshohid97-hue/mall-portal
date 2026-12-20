import "server-only";
// Map versions (Stage 3, F18): open a draft, save it, publish it, list versions.
// The draft document is the source; floors/zones rows are a derived index that
// is rewritten on every save so stores can be found on the map with SQL.
// Rules: superadmin and content manager edit; only the superadmin publishes (#66).
// Every write runs in one transaction with the RLS context and an audit row.
import { Prisma } from "@/generated/prisma/client";
import { checkMap, hasErrors, type Issue } from "@/lib/map/check";
import { EMPTY_DOC, parseMapDoc, type MapDoc } from "@/lib/map/doc";
import { canMap, type MapAction } from "@/lib/permissions";
import type { Actor } from "./catalog";
import { withDbContext, type DbContext } from "./db";

export type { Actor };
export type MapError = "forbidden" | "notFound" | "stale" | "invalid" | "blocked" | "noteRequired" | "notDraft";
export type MapResult<T = Record<never, never>> = ({ ok: true } & T) | { ok: false; error: MapError; detail?: string; issues?: Issue[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Tx = Parameters<Parameters<typeof withDbContext>[1]>[0];

const ctx = (actor: Actor): DbContext => ({ userId: actor.userId, storeIds: [], isMallStaff: true });
const allowed = (actor: Actor, action: MapAction) => canMap(actor.access, action);
const fail = (error: MapError, extra: { detail?: string; issues?: Issue[] } = {}) => ({ ok: false as const, error, ...extra });

async function audit(tx: Tx, actor: Actor, action: string, entityId: string, before: unknown, after: unknown) {
  const json = (v: unknown) => (v === null ? Prisma.DbNull : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue));
  await tx.auditLog.create({
    data: { actorId: actor.userId, actorKind: "staff", action, entity: "map", entityId, before: json(before), after: json(after) },
  });
}

/** What the audit log keeps about a document: sizes, not the whole drawing. */
function summary(doc: MapDoc) {
  return {
    floors: doc.floors.length,
    zones: doc.floors.reduce((n, f) => n + f.zones.length, 0),
    linked: doc.floors.reduce((n, f) => n + f.zones.filter((z) => z.storeId).length, 0),
    markers: doc.floors.reduce((n, f) => n + f.markers.length, 0),
    paths: doc.floors.reduce((n, f) => n + f.paths.nodes.length, 0),
  };
}

const versionSelect = {
  id: true,
  number: true,
  status: true,
  revision: true,
  note: true,
  authorId: true,
  publishedBy: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.MapVersionSelect;

export type VersionRow = Prisma.MapVersionGetPayload<{ select: typeof versionSelect }>;

/** Stores the editor can link a zone to (any status: a store may be drawn before it opens). */
async function linkableStores(tx: Tx) {
  const stores = await tx.store.findMany({
    select: { id: true, name: true, unit: true, logoUrl: true, status: true },
    orderBy: { unit: "asc" },
  });
  const cats = await tx.storeCategory.findMany({ select: { storeId: true, category: { select: { name: true } } } });
  const byStore = new Map<string, unknown[]>();
  for (const c of cats) byStore.set(c.storeId, [...(byStore.get(c.storeId) ?? []), c.category.name]);
  return stores.map((s) => ({ ...s, categories: byStore.get(s.id) ?? [] }));
}

export type EditorState = {
  draft: (VersionRow & { doc: MapDoc }) | null;
  published: VersionRow | null;
  stores: Awaited<ReturnType<typeof linkableStores>>;
  canEdit: boolean;
  canPublish: boolean;
};

export async function getEditorState(actor: Actor): Promise<EditorState | null> {
  if (!allowed(actor, "view")) return null;
  return withDbContext(ctx(actor), async (tx) => {
    const draft = await tx.mapVersion.findFirst({ where: { status: "draft" }, select: { ...versionSelect, doc: true } });
    const published = await tx.mapVersion.findFirst({ where: { status: "published" }, select: versionSelect });
    const stores = await linkableStores(tx);
    const parsed = draft ? parseMapDoc(draft.doc) : null;
    return {
      draft: draft ? { ...draft, doc: parsed?.ok ? parsed.doc : EMPTY_DOC } : null,
      published,
      stores,
      canEdit: allowed(actor, "edit"),
      canPublish: allowed(actor, "publish"),
    };
  });
}

export async function listVersions(actor: Actor): Promise<(VersionRow & { summary: ReturnType<typeof summary> })[] | null> {
  if (!allowed(actor, "view")) return null;
  return withDbContext(ctx(actor), async (tx) => {
    const rows = await tx.mapVersion.findMany({ select: { ...versionSelect, doc: true }, orderBy: { number: "desc" } });
    return rows.map(({ doc, ...row }) => {
      const parsed = parseMapDoc(doc);
      return { ...row, summary: summary(parsed.ok ? parsed.doc : EMPTY_DOC) };
    });
  });
}

/** Rewrite the derived floors/zones rows of a version from its document. */
async function reindex(tx: Tx, versionId: string, doc: MapDoc) {
  await tx.zone.deleteMany({ where: { mapVersionId: versionId } });
  await tx.floor.deleteMany({ where: { mapVersionId: versionId } });
  const known = new Set(
    (await tx.store.findMany({ select: { id: true } })).map((s) => s.id),
  );
  for (const [i, f] of doc.floors.entries()) {
    const floor = await tx.floor.create({
      data: { mapVersionId: versionId, key: f.id, level: f.level, name: f.name, sortOrder: i, width: Math.round(f.width), height: Math.round(f.height) },
      select: { id: true },
    });
    if (f.zones.length) {
      await tx.zone.createMany({
        data: f.zones.map((z) => ({
          mapVersionId: versionId,
          floorId: floor.id,
          key: z.id,
          type: z.type,
          polygon: z.points,
          storeId: z.storeId && known.has(z.storeId) ? z.storeId : null,
          label: z.label ?? Prisma.DbNull,
        })),
      });
    }
  }
}

/**
 * Open the draft, creating it if none exists: a copy of `fromId` (an older
 * version, to roll back) or of the published version, or an empty map.
 */
export async function openDraft(actor: Actor, fromId?: string): Promise<MapResult<{ id: string }>> {
  if (!allowed(actor, "edit")) return fail("forbidden");
  if (fromId !== undefined && !UUID.test(fromId)) return fail("notFound");
  return withDbContext(ctx(actor), async (tx) => {
    // Serialize draft creation: two editors clicking "open" at once get one draft.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('map_versions.draft'))`;
    const existing = await tx.mapVersion.findFirst({ where: { status: "draft" }, select: { id: true } });
    // Rolling back while a draft exists would silently hand back that draft instead.
    if (existing) return fromId ? fail("stale") : { ok: true as const, id: existing.id };
    const source = fromId
      ? await tx.mapVersion.findUnique({ where: { id: fromId }, select: { id: true, number: true, doc: true } })
      : await tx.mapVersion.findFirst({ where: { status: "published" }, select: { id: true, number: true, doc: true } });
    if (fromId && !source) return fail("notFound");
    const parsed = source ? parseMapDoc(source.doc) : null;
    const doc = parsed?.ok ? parsed.doc : EMPTY_DOC;
    const last = await tx.mapVersion.aggregate({ _max: { number: true } });
    const draft = await tx.mapVersion.create({
      data: { number: (last._max.number ?? 0) + 1, status: "draft", doc, authorId: actor.userId },
      select: { id: true, number: true },
    });
    await reindex(tx, draft.id, doc);
    await audit(tx, actor, "map.draft.open", draft.id, null, { number: draft.number, from: source?.number ?? null, ...summary(doc) });
    return { ok: true as const, id: draft.id };
  });
}

export async function saveDraft(actor: Actor, id: string, revision: number, raw: unknown): Promise<MapResult<{ revision: number }>> {
  if (!allowed(actor, "edit")) return fail("forbidden");
  if (!UUID.test(id) || !Number.isInteger(revision)) return fail("notFound");
  const parsed = parseMapDoc(raw);
  if (!parsed.ok) return fail("invalid", { detail: parsed.error });
  const doc = parsed.doc;
  return withDbContext(ctx(actor), async (tx) => {
    const rows = await tx.$queryRaw<{ status: string; revision: number }[]>`
      SELECT status::text, revision FROM map_versions WHERE id = ${id}::uuid FOR UPDATE`;
    const row = rows[0];
    if (!row) return fail("notFound");
    if (row.status !== "draft") return fail("notDraft");
    if (row.revision !== revision) return fail("stale");
    const next = revision + 1;
    await tx.mapVersion.update({ where: { id }, data: { doc, revision: next } });
    await reindex(tx, id, doc);
    await audit(tx, actor, "map.draft.save", id, { revision }, { revision: next, ...summary(doc) });
    return { ok: true as const, revision: next };
  });
}

/** Issues of the current draft (for the "Tekshirish" button and before publishing). */
export async function checkDraft(actor: Actor, id: string): Promise<MapResult<{ issues: Issue[] }>> {
  if (!allowed(actor, "view")) return fail("forbidden");
  if (!UUID.test(id)) return fail("notFound");
  return withDbContext(ctx(actor), async (tx) => {
    const v = await tx.mapVersion.findUnique({ where: { id }, select: { doc: true } });
    if (!v) return fail("notFound");
    const parsed = parseMapDoc(v.doc);
    if (!parsed.ok) return fail("invalid", { detail: parsed.error });
    const ids = new Set((await tx.store.findMany({ select: { id: true } })).map((s) => s.id));
    return { ok: true as const, issues: checkMap(parsed.doc, ids) };
  });
}

/**
 * Publish the draft the publisher saw (`revision`). Errors block; warnings need
 * a note. The previous published version is archived. Superadmin only.
 */
export async function publishDraft(actor: Actor, id: string, revision: number, note: string): Promise<MapResult> {
  if (!allowed(actor, "publish")) return fail("forbidden");
  if (!UUID.test(id) || !Number.isInteger(revision)) return fail("notFound");
  const cleanNote = note.trim().slice(0, 500);
  return withDbContext(ctx(actor), async (tx) => {
    const rows = await tx.$queryRaw<{ status: string; revision: number; doc: unknown; number: number }[]>`
      SELECT status::text, revision, doc, number FROM map_versions WHERE id = ${id}::uuid FOR UPDATE`;
    const row = rows[0];
    if (!row) return fail("notFound");
    if (row.status !== "draft") return fail("notDraft");
    if (row.revision !== revision) return fail("stale");
    const parsed = parseMapDoc(row.doc);
    if (!parsed.ok) return fail("invalid", { detail: parsed.error });
    const ids = new Set((await tx.store.findMany({ select: { id: true } })).map((s) => s.id));
    const issues = checkMap(parsed.doc, ids);
    if (hasErrors(issues)) return fail("blocked", { issues });
    if (issues.length && !cleanNote) return fail("noteRequired", { issues });

    const previous = await tx.mapVersion.findFirst({ where: { status: "published" }, select: { id: true, number: true } });
    if (previous) await tx.mapVersion.update({ where: { id: previous.id }, data: { status: "archived" } });
    // The index must match what goes live (a draft may have been written by a seed or an old app version).
    await reindex(tx, id, parsed.doc);
    await tx.mapVersion.update({
      where: { id },
      data: { status: "published", publishedAt: new Date(), publishedBy: actor.userId, note: cleanNote || null },
    });
    await audit(tx, actor, "map.publish", id, previous ? { published: previous.number } : null, {
      published: row.number,
      note: cleanNote || null,
      warnings: issues.map((i) => i.code),
      ...summary(parsed.doc),
    });
    return { ok: true as const };
  });
}

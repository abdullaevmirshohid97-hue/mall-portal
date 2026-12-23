import "server-only";
// Admin catalog: stores and categories (Stage 2A; PRD F5, F10, F20).
// Every write: role check -> validation -> one transaction with the RLS context
// and an append-only audit_log row (before/after). The actor always comes from
// the server-side session, never from form input.
import { Prisma } from "@/generated/prisma/client";
import {
  buildSearchText,
  completeness,
  missingForPublish,
  parseCategoryInput,
  parseStoreInput,
  type CardItem,
  type FieldErrors,
  type LocalizedText,
  type StoreInput,
} from "@/lib/catalog";
import { canCatalog, type Access, type CatalogAction } from "@/lib/permissions";
import { logoUrl } from "@/lib/images";
import { LOGO_LIMITS, inspectImage, mediaQueueLength, removeLogoFiles, writeLogoFiles } from "./media";
import { randomUUID } from "node:crypto";
import { parseOrderSteps } from "@/lib/orders";
import { DEFAULT_STORE_PERMS, needsStepUp, parseStorePerms, storePermsSelect, type StorePerms } from "@/lib/store-perms";
import type { StepUpResult } from "./step-up";
import { contentAge } from "./freshness";
import { withDbContext, type DbContext } from "./db";

/** A signed-in admin user; access comes from the session (their role row), never from a form. */
export type Actor = { userId: string; access: Access };
export type ActionResult = { ok: true; id: string } | { ok: false; errors: FieldErrors; missing?: CardItem[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (errors: FieldErrors, missing?: CardItem[]): ActionResult => ({ ok: false, errors, missing });
const FORBIDDEN = fail({ _form: "forbidden" });
const NOT_FOUND = fail({ _form: "notFound" });

function contextFor(actor: Actor): DbContext {
  // Admin-area roles are mall staff; RLS then allows catalog writes.
  return { userId: actor.userId, storeIds: [], isMallStaff: true };
}

function allowed(actor: Actor, action: CatalogAction) {
  return canCatalog(actor.access, action);
}

type Tx = Parameters<Parameters<typeof withDbContext>[1]>[0];

/** Plain JSON copy (dates -> strings) for the audit log. */
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

async function audit(
  tx: Tx,
  actor: Actor,
  action: string,
  entity: "store" | "category",
  entityId: string,
  before: unknown,
  after: unknown,
) {
  await tx.auditLog.create({
    data: {
      actorId: actor.userId,
      actorKind: "staff",
      action,
      entity,
      entityId,
      storeId: entity === "store" ? entityId : null,
      before: before === null ? Prisma.DbNull : json(before),
      after: after === null ? Prisma.DbNull : json(after),
    },
  });
}

function knownError(error: unknown): FieldErrors | null {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return null;
  if (error.code === "P2002") return { slug: "slugTaken" };
  if (error.code === "P2003") return { categoryIds: "invalid" };
  return null;
}

// ---------------------------------------------------------------- stores

/**
 * Locks the store row for the rest of the transaction. Every write that reads
 * the store first (update, delete, logo, permissions) takes it, so two staff
 * members cannot interleave (e.g. delete vs logo upload, two permission saves).
 */
async function lockStore(tx: Tx, id: string): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM stores WHERE id = ${id}::uuid FOR UPDATE`;
  return rows.length > 0;
}

const storeSelect = {
  id: true,
  slug: true,
  name: true,
  description: true,
  unit: true,
  phone: true,
  telegram: true,
  openingHours: true,
  logoUrl: true,
  status: true,
  completeness: true,
  updatedAt: true,
  categories: { select: { categoryId: true } },
} satisfies Prisma.StoreSelect;

export type StoreRecord = Prisma.StoreGetPayload<{ select: typeof storeSelect }>;

export async function listStores(actor: Actor) {
  if (!allowed(actor, "view")) return null;
  return withDbContext(contextFor(actor), async (tx) => {
    const rows = await tx.store.findMany({
      select: { id: true, slug: true, name: true, unit: true, status: true, completeness: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
    });
    const age = await contentAge(tx, rows.map((r) => r.id));
    return rows.map((r) => ({ ...r, contentDays: age.get(r.id) ?? 0 }));
  });
}

export async function getStore(actor: Actor, id: string): Promise<StoreRecord | null> {
  if (!allowed(actor, "view") || !UUID.test(id)) return null;
  return withDbContext(contextFor(actor), (tx) => tx.store.findUnique({ where: { id }, select: storeSelect }));
}

function storeData(input: StoreInput, logoUrl: string | null) {
  const card = { ...input, logoUrl };
  return {
    slug: input.slug,
    name: input.name,
    description: input.description,
    unit: input.unit ?? null,
    phone: input.phone ?? null,
    telegram: input.telegram ?? null,
    openingHours: input.openingHours ?? Prisma.DbNull,
    status: input.status,
    completeness: completeness(card),
    searchText: buildSearchText(input.name, input.unit),
  };
}

function publishBlock(input: StoreInput, logoUrl: string | null): ActionResult | null {
  if (input.status !== "published") return null;
  const missing = missingForPublish({ ...input, logoUrl });
  return missing.length ? fail({ status: "publishMissing" }, missing) : null;
}

export async function createStore(actor: Actor, raw: unknown): Promise<ActionResult> {
  if (!allowed(actor, "edit")) return FORBIDDEN;
  const parsed = parseStoreInput(raw);
  if (!parsed.ok) return fail(parsed.errors);
  const input = parsed.value;
  const blocked = publishBlock(input, null);
  if (blocked) return blocked;

  try {
    return await withDbContext(contextFor(actor), async (tx) => {
      const store = await tx.store.create({
        data: { ...storeData(input, null), categories: { create: input.categoryIds.map((categoryId) => ({ categoryId })) } },
        select: storeSelect,
      });
      await audit(tx, actor, "store.create", "store", store.id, null, store);
      return { ok: true, id: store.id } as const;
    });
  } catch (error) {
    const errors = knownError(error);
    if (errors) return fail(errors);
    throw error;
  }
}

export async function updateStore(actor: Actor, id: string, raw: unknown): Promise<ActionResult> {
  if (!allowed(actor, "edit")) return FORBIDDEN;
  if (!UUID.test(id)) return NOT_FOUND;
  const parsed = parseStoreInput(raw);
  if (!parsed.ok) return fail(parsed.errors);
  const input = parsed.value;

  try {
    return await withDbContext(contextFor(actor), async (tx) => {
      if (!(await lockStore(tx, id))) return NOT_FOUND;
      const before = await tx.store.findUnique({ where: { id }, select: storeSelect });
      if (!before) return NOT_FOUND;
      const blocked = publishBlock(input, before.logoUrl);
      if (blocked) return blocked;
      await tx.storeCategory.deleteMany({ where: { storeId: id } });
      const after = await tx.store.update({
        where: { id },
        data: {
          ...storeData(input, before.logoUrl),
          categories: { create: input.categoryIds.map((categoryId) => ({ categoryId })) },
        },
        select: storeSelect,
      });
      await audit(tx, actor, "store.update", "store", id, before, after);
      return { ok: true, id } as const;
    });
  } catch (error) {
    const errors = knownError(error);
    if (errors) return fail(errors);
    throw error;
  }
}

export async function deleteStore(actor: Actor, id: string): Promise<ActionResult> {
  if (!allowed(actor, "delete")) return FORBIDDEN;
  if (!UUID.test(id)) return NOT_FOUND;
  const result = await withDbContext(contextFor(actor), async (tx) => {
    if (!(await lockStore(tx, id))) return NOT_FOUND;
    const before = await tx.store.findUnique({ where: { id }, select: storeSelect });
    if (!before) return NOT_FOUND;
    // Payment keys and payments are money history (Stage 8): such a store is hidden, never deleted.
    if ((await tx.paymentCredential.count({ where: { storeId: id } })) > 0) return { ok: false, errors: { _form: "hasPayments" } } as const;
    // Stock history likewise (Stage 9).
    if ((await tx.stockMovement.count({ where: { storeId: id } })) > 0) return { ok: false, errors: { _form: "hasStock" } } as const;
    await tx.store.delete({ where: { id } });
    await audit(tx, actor, "store.delete", "store", id, before, null);
    return { ok: true, id, logoId: LOGO_URL.exec(before.logoUrl ?? "")?.[1] ?? null } as const;
  });
  // The logo files go only after the delete is committed.
  if ("logoId" in result && result.logoId) await removeLogoFiles(result.logoId);
  return result.ok ? { ok: true, id } : result;
}

// ------------------------------------------------------------- store logo

const LOGO_URL = /^\/media\/l\/([0-9a-f-]{36})\/256\.webp$/;
/** At most this many uploads may wait for a resize slot before we answer "busy". */
const MAX_MEDIA_QUEUE = 8;

function cardOf(s: StoreRecord, logoUrl: string | null) {
  const hours = s.openingHours as StoreInput["openingHours"] | null;
  return {
    name: s.name as LocalizedText,
    description: (s.description ?? {}) as LocalizedText,
    unit: s.unit ?? undefined,
    phone: s.phone ?? undefined,
    telegram: s.telegram ?? undefined,
    openingHours: hours ?? undefined,
    logoUrl,
    categoryIds: s.categories.map((c) => c.categoryId),
  };
}

/** Swaps the logo URL in one audited transaction and returns the old logo id (its files go after commit). */
async function swapLogo(actor: Actor, storeId: string, url: string | null, action: string) {
  return withDbContext(contextFor(actor), async (tx) => {
    if (!(await lockStore(tx, storeId))) return null;
    const before = await tx.store.findUnique({ where: { id: storeId }, select: storeSelect });
    if (!before) return null;
    await tx.store.update({ where: { id: storeId }, data: { logoUrl: url, completeness: completeness(cardOf(before, url)) } });
    await audit(tx, actor, action, "store", storeId, { logoUrl: before.logoUrl }, { logoUrl: url });
    return { oldId: LOGO_URL.exec(before.logoUrl ?? "")?.[1] ?? null };
  });
}

/**
 * New store logo (content manager or superadmin). Order: role -> checks on the
 * bytes -> files -> DB. If the DB step fails the new files are removed; the old
 * logo's files are removed only after the new URL is committed.
 */
export async function setStoreLogo(actor: Actor, storeId: string, buffer: Buffer): Promise<ActionResult> {
  if (!allowed(actor, "edit")) return FORBIDDEN;
  if (!UUID.test(storeId)) return NOT_FOUND;
  if (buffer.byteLength === 0) return fail({ logo: "imageMissing" });
  if (mediaQueueLength() >= MAX_MEDIA_QUEUE) return fail({ logo: "imageBusy" });
  const inspected = await inspectImage(buffer, LOGO_LIMITS);
  if (!inspected.ok) return fail({ logo: inspected.error });

  const logoId = randomUUID();
  try {
    await writeLogoFiles(logoId, buffer);
  } catch {
    // The header looked fine but the pixels did not decode.
    await removeLogoFiles(logoId);
    return fail({ logo: "imageBroken" });
  }
  let swapped: { oldId: string | null } | null;
  try {
    swapped = await swapLogo(actor, storeId, logoUrl(logoId, 256), "store.logo.set");
  } catch (error) {
    await removeLogoFiles(logoId);
    throw error;
  }
  if (!swapped) {
    await removeLogoFiles(logoId);
    return NOT_FOUND;
  }
  if (swapped.oldId) await removeLogoFiles(swapped.oldId);
  return { ok: true, id: storeId };
}

export async function removeStoreLogo(actor: Actor, storeId: string): Promise<ActionResult> {
  if (!allowed(actor, "edit")) return FORBIDDEN;
  if (!UUID.test(storeId)) return NOT_FOUND;
  const swapped = await swapLogo(actor, storeId, null, "store.logo.remove");
  if (!swapped) return NOT_FOUND;
  if (swapped.oldId) await removeLogoFiles(swapped.oldId);
  return { ok: true, id: storeId };
}

// ----------------------------------------------------- permission matrix (F29)

export type StorePermsRecord = { perms: StorePerms; steps: string[]; promoSmsMonthly: number; version: number };

/** The store's permission row, or the defaults (version 0) when the mall never set one. */
export async function getStorePerms(actor: Actor, storeId: string): Promise<StorePermsRecord | null> {
  if (!allowed(actor, "view") || !UUID.test(storeId)) return null;
  return withDbContext(contextFor(actor), async (tx) => {
    const row = await tx.storePermission.findUnique({ where: { storeId }, select: { ...storePermsSelect, orderSteps: true, promoSmsMonthly: true, version: true } });
    if (!row) return { perms: DEFAULT_STORE_PERMS, steps: [], promoSmsMonthly: 0, version: 0 };
    const { version, orderSteps, promoSmsMonthly, ...perms } = row;
    return { perms, steps: orderSteps, promoSmsMonthly, version };
  });
}

/**
 * Saves the whole matrix. `expectedVersion` is the version the form was opened
 * with: if someone saved in between, the save is refused ("stale") instead of
 * silently overwriting their change. Every save bumps the version (S21) and is audited.
 */
export async function updateStorePerms(
  actor: Actor,
  storeId: string,
  raw: { contentMode?: unknown; flags: Partial<Record<string, unknown>>; steps?: readonly unknown[]; promoSmsMonthly?: unknown },
  expectedVersion: unknown,
  /** Checks the superadmin's fresh 2FA code; asked only when a money or data switch changes. */
  confirm?: () => Promise<StepUpResult>,
): Promise<ActionResult> {
  if (!allowed(actor, "permissions")) return FORBIDDEN;
  if (!UUID.test(storeId)) return NOT_FOUND;
  const perms = parseStorePerms(raw);
  if (!perms) return fail({ _form: "invalid" });
  const expected = typeof expectedVersion === "string" && /^\d{1,9}$/.test(expectedVersion) ? Number(expectedVersion) : NaN;
  if (!Number.isInteger(expected)) return fail({ _form: "invalid" });
  const sms = raw.promoSmsMonthly;
  if (sms !== undefined && !(typeof sms === "string" && /^\d{1,6}$/.test(sms.trim()) && Number(sms) <= 100_000)) return fail({ promoSmsMonthly: "invalid" });

  return withDbContext(contextFor(actor), async (tx) => {
    // Lock the store row, not the permissions row: before the first save there is
    // no permissions row to lock, and two saves at version 0 must not both pass.
    if (!(await lockStore(tx, storeId))) return NOT_FOUND;
    const row = await tx.storePermission.findUnique({ where: { storeId }, select: { version: true } });
    const current = row?.version ?? 0;
    if (current !== expected) return fail({ _form: "stale" });

    // Only the form sends steps; another caller leaves them as they are.
    const extra = { ...(raw.steps ? { orderSteps: parseOrderSteps(raw.steps) as string[] } : {}), ...(sms !== undefined ? { promoSmsMonthly: Number(sms) } : {}) };
    const before = current === 0 ? null : await tx.storePermission.findUnique({ where: { storeId }, select: { ...storePermsSelect, orderSteps: true, promoSmsMonthly: true } });
    // SMS are paid by the mall, so their number is a money switch too.
    const smsChanged = extra.promoSmsMonthly !== undefined && extra.promoSmsMonthly !== (before?.promoSmsMonthly ?? 0);
    if (smsChanged || needsStepUp((before as StorePerms | null) ?? DEFAULT_STORE_PERMS, perms)) {
      const r = confirm ? await confirm() : "badCode";
      if (r !== "ok") return fail(r === "badCode" ? { code: "badCode" } : { _form: r === "noTwoFactor" ? "twoFactorRequired" : "tooManyAttempts" });
    }
    const after = await tx.storePermission.upsert({
      where: { storeId },
      create: { storeId, ...perms, ...extra },
      update: { ...perms, ...extra, version: { increment: 1 } },
      select: { ...storePermsSelect, orderSteps: true, promoSmsMonthly: true, version: true },
    });
    await audit(tx, actor, "store.permissions.update", "store", storeId, before, after);
    return { ok: true, id: storeId } as const;
  });
}

// ------------------------------------------------------------ categories

export async function listCategories(actor: Actor) {
  if (!allowed(actor, "view")) return null;
  return withDbContext(contextFor(actor), (tx) =>
    tx.category.findMany({
      select: { id: true, slug: true, name: true, sortOrder: true, _count: { select: { stores: true } } },
      orderBy: [{ sortOrder: "asc" }, { slug: "asc" }],
    }),
  );
}

export async function getCategory(actor: Actor, id: string) {
  if (!allowed(actor, "view") || !UUID.test(id)) return null;
  return withDbContext(contextFor(actor), (tx) =>
    tx.category.findUnique({ where: { id }, select: { id: true, slug: true, name: true, sortOrder: true } }),
  );
}

export async function createCategory(actor: Actor, raw: unknown): Promise<ActionResult> {
  if (!allowed(actor, "edit")) return FORBIDDEN;
  const parsed = parseCategoryInput(raw);
  if (!parsed.ok) return fail(parsed.errors);
  try {
    return await withDbContext(contextFor(actor), async (tx) => {
      const category = await tx.category.create({ data: parsed.value });
      await audit(tx, actor, "category.create", "category", category.id, null, category);
      return { ok: true, id: category.id } as const;
    });
  } catch (error) {
    const errors = knownError(error);
    if (errors) return fail(errors);
    throw error;
  }
}

export async function updateCategory(actor: Actor, id: string, raw: unknown): Promise<ActionResult> {
  if (!allowed(actor, "edit")) return FORBIDDEN;
  if (!UUID.test(id)) return NOT_FOUND;
  const parsed = parseCategoryInput(raw);
  if (!parsed.ok) return fail(parsed.errors);
  try {
    return await withDbContext(contextFor(actor), async (tx) => {
      const before = await tx.category.findUnique({ where: { id } });
      if (!before) return NOT_FOUND;
      const after = await tx.category.update({ where: { id }, data: parsed.value });
      await audit(tx, actor, "category.update", "category", id, before, after);
      return { ok: true, id } as const;
    });
  } catch (error) {
    const errors = knownError(error);
    if (errors) return fail(errors);
    throw error;
  }
}

/**
 * Deleting a category also removes it from every store (store_categories cascade),
 * so those stores get their completeness recomputed in the same transaction.
 */
export async function deleteCategory(actor: Actor, id: string): Promise<ActionResult> {
  if (!allowed(actor, "delete")) return FORBIDDEN;
  if (!UUID.test(id)) return NOT_FOUND;
  return withDbContext(contextFor(actor), async (tx) => {
    const before = await tx.category.findUnique({ where: { id } });
    if (!before) return NOT_FOUND;
    const links = await tx.storeCategory.findMany({ where: { categoryId: id }, select: { storeId: true } });
    await tx.category.delete({ where: { id } });
    for (const { storeId } of links) {
      const store = await tx.store.findUnique({ where: { id: storeId }, select: storeSelect });
      if (!store) continue;
      const card = {
        name: store.name as StoreInput["name"],
        description: (store.description ?? {}) as StoreInput["description"],
        unit: store.unit ?? undefined,
        phone: store.phone ?? undefined,
        telegram: store.telegram ?? undefined,
        openingHours: (store.openingHours ?? undefined) as StoreInput["openingHours"],
        logoUrl: store.logoUrl,
        categoryIds: store.categories.map((c) => c.categoryId),
      };
      await tx.store.update({ where: { id: storeId }, data: { completeness: completeness(card) } });
    }
    await audit(tx, actor, "category.delete", "category", id, before, null);
    return { ok: true, id } as const;
  });
}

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
  type StoreInput,
} from "@/lib/catalog";
import { canCatalog, type CatalogAction } from "@/lib/permissions";
import { withDbContext, type DbContext } from "./db";

export type Actor = { userId: string; role: string };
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
  return canCatalog(actor.role, action);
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
  return withDbContext(contextFor(actor), (tx) =>
    tx.store.findMany({
      select: { id: true, slug: true, name: true, unit: true, status: true, completeness: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
    }),
  );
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
  return withDbContext(contextFor(actor), async (tx) => {
    const before = await tx.store.findUnique({ where: { id }, select: storeSelect });
    if (!before) return NOT_FOUND;
    await tx.store.delete({ where: { id } });
    await audit(tx, actor, "store.delete", "store", id, before, null);
    return { ok: true, id } as const;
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

// Integration tests against the local Postgres (infra/docker-compose.dev.yml).
// Run with: npm run test:db   (needs web/.env with DATABASE_URL and MIGRATION_DATABASE_URL)
// Checklist: S22 (tenant boundary), S23 (RLS, db_app role), S25 (append-only audit log).
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { toPgUuidArray, type DbContext } from "./db-context";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const app = new Client({ connectionString: process.env.DATABASE_URL });

const storeA = randomUUID(); // published
const storeB = randomUUID(); // draft
const run = randomUUID().slice(0, 8);

async function asApp<T>(ctx: DbContext | null, work: () => Promise<T>): Promise<T> {
  await app.query("BEGIN");
  try {
    if (ctx) {
      await app.query(
        "SELECT set_config('app.user_id', $1, true), set_config('app.store_ids', $2, true), set_config('app.is_mall_staff', $3, true)",
        [ctx.userId ?? "", toPgUuidArray(ctx.storeIds), ctx.isMallStaff ? "true" : "false"],
      );
    }
    return await work();
  } finally {
    await app.query("ROLLBACK");
  }
}

const tenantA: DbContext = { userId: "user-a", storeIds: [storeA], isMallStaff: false };
const mallStaff: DbContext = { userId: "admin", storeIds: [], isMallStaff: true };

beforeAll(async () => {
  await owner.connect();
  await app.connect();
  await owner.query(
    `INSERT INTO stores (id, slug, name, status, updated_at) VALUES
       ($1, $3, '{"uz":"A"}', 'published', now()),
       ($2, $4, '{"uz":"B"}', 'draft', now())`,
    [storeA, storeB, `test-a-${run}`, `test-b-${run}`],
  );
  await owner.query(
    `INSERT INTO store_permissions (store_id, updated_at) VALUES ($1, now()), ($2, now())`,
    [storeA, storeB],
  );
  await owner.query(
    `INSERT INTO promotions (store_id, title, starts_at, ends_at, status, updated_at) VALUES
       ($1, '{"uz":"A draft"}', now() - interval '1 day', now() + interval '1 day', 'draft', now()),
       ($2, '{"uz":"B draft"}', now() - interval '1 day', now() + interval '1 day', 'draft', now())`,
    [storeA, storeB],
  );
});

afterAll(async () => {
  await owner.query("DELETE FROM stores WHERE id = ANY($1::uuid[])", [[storeA, storeB]]);
  await owner.end();
  await app.end();
});

const ids = (rows: { id?: string; store_id?: string }[]) => rows.map((r) => r.id ?? r.store_id);

describe("db_app role (S23)", () => {
  it("is not a superuser and cannot bypass RLS", async () => {
    const { rows } = await app.query(
      "SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user",
    );
    expect(rows[0]).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  it("cannot drop or alter tables (not the owner)", async () => {
    await expect(asApp(null, () => app.query("DROP TABLE stores"))).rejects.toThrow(/owner|permission/i);
  });

  it("cannot read Prisma's migration history", async () => {
    await expect(asApp(null, () => app.query("SELECT 1 FROM _prisma_migrations"))).rejects.toThrow(/permission/i);
  });
});

describe("tenant isolation with RLS (S22)", () => {
  it("anonymous visitors see only published stores", async () => {
    const rows = await asApp(null, async () =>
      (await app.query("SELECT id FROM stores WHERE id = ANY($1::uuid[])", [[storeA, storeB]])).rows,
    );
    expect(ids(rows)).toEqual([storeA]);
  });

  it("a tenant sees its own permissions and promotions, never another store's", async () => {
    const perms = await asApp(tenantA, async () =>
      (await app.query("SELECT store_id FROM store_permissions WHERE store_id = ANY($1::uuid[])", [[storeA, storeB]])).rows,
    );
    expect(ids(perms)).toEqual([storeA]);

    const promos = await asApp(tenantA, async () =>
      (await app.query("SELECT store_id FROM promotions WHERE store_id = ANY($1::uuid[])", [[storeA, storeB]])).rows,
    );
    expect(ids(promos)).toEqual([storeA]);
  });

  it("a tenant cannot create a promotion for another store", async () => {
    await expect(
      asApp(tenantA, () =>
        app.query(
          `INSERT INTO promotions (store_id, title, starts_at, ends_at, updated_at)
           VALUES ($1, '{"uz":"x"}', now(), now() + interval '1 day', now())`,
          [storeB],
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("a tenant cannot change another store or its own permissions", async () => {
    const updatedOther = await asApp(tenantA, async () =>
      (await app.query("UPDATE stores SET phone = 'x' WHERE id = $1", [storeB])).rowCount,
    );
    expect(updatedOther).toBe(0);

    const updatedPerms = await asApp(tenantA, async () =>
      (await app.query("UPDATE store_permissions SET can_view_sales = true WHERE store_id = $1", [storeA])).rowCount,
    );
    expect(updatedPerms).toBe(0);
  });

  it("mall staff see every store", async () => {
    const rows = await asApp(mallStaff, async () =>
      (await app.query("SELECT id FROM stores WHERE id = ANY($1::uuid[]) ORDER BY slug", [[storeA, storeB]])).rows,
    );
    expect(ids(rows)).toEqual([storeA, storeB]);
  });

  it("a forged store id that is not a UUID is rejected before it reaches SQL", () => {
    expect(() => toPgUuidArray([`${storeA},${storeB}`])).toThrow();
  });
});

describe("append-only audit log (S25)", () => {
  const insert = (action: string) =>
    app.query(
      `INSERT INTO audit_log (actor_kind, action, entity, store_id) VALUES ('staff', $1, 'store', $2)
       RETURNING id, prev_hash, hash`,
      [action, storeA],
    );

  it("chains each row to the previous one", async () => {
    const [first, second] = await asApp(tenantA, async () => {
      const a = (await insert(`test-1-${run}`)).rows[0];
      const b = (await insert(`test-2-${run}`)).rows[0];
      return [a, b];
    });
    expect(first.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(second.prev_hash).toBe(first.hash);
    expect(BigInt(second.id)).toBeGreaterThan(BigInt(first.id));
  });

  it("db_app cannot update or delete audit rows", async () => {
    await expect(
      asApp(mallStaff, async () => {
        await insert(`test-3-${run}`);
        await app.query("UPDATE audit_log SET action = 'changed'");
      }),
    ).rejects.toThrow(/permission denied/i);
    await expect(asApp(mallStaff, () => app.query("DELETE FROM audit_log"))).rejects.toThrow(/permission denied/i);
  });

  it("even the owner cannot change a row (trigger), and the chain verifies", async () => {
    await owner.query("BEGIN");
    try {
      await owner.query(
        `INSERT INTO audit_log (actor_kind, action, entity) VALUES ('system', $1, 'test')`,
        [`test-4-${run}`],
      );
      await expect(owner.query("UPDATE audit_log SET action = 'x'")).rejects.toThrow(/append-only/);
    } finally {
      await owner.query("ROLLBACK");
    }
    const { rows } = await owner.query("SELECT audit_log_verify() AS broken");
    expect(rows[0].broken).toBeNull();
  });
});

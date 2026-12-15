// Integration tests for map versions (Stage 3, F18) against the local Postgres.
// The map has one draft and one published version at most, so the test moves
// the existing map rows aside (temp tables on the owner connection) and puts
// them back afterwards.
import "dotenv/config";
import { BUILTIN_ROLES, NO_ACCESS, SUPERADMIN_ACCESS, accessFor } from "@/lib/permissions";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newFloor, type MapDoc } from "@/lib/map/doc";
import { rect } from "@/lib/map/geometry";
import { withPublicDb } from "./db";
import { getPublicMap, storeOnMap } from "./public-map";
import { checkDraft, getEditorState, listVersions, openDraft, publishDraft, saveDraft, type Actor } from "./map";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const boss: Actor = { userId: `boss-${run}`, access: SUPERADMIN_ACCESS };
const editor: Actor = { userId: `editor-${run}`, access: accessFor("staff", BUILTIN_ROLES.content_manager) };
const analyst: Actor = { userId: `analyst-${run}`, access: accessFor("staff", BUILTIN_ROLES.analyst) };
const tenant: Actor = { userId: `tenant-${run}`, access: NO_ACCESS };
let storeId = "";

function docWith(storeLinked: boolean): MapDoc {
  const f = newFloor("f1", 1);
  return {
    floors: [
      {
        ...f,
        zones: [{ id: "z1", type: "store", points: rect(100, 100, 80, 80), storeId: storeLinked ? storeId : null }],
        paths: { nodes: [{ id: "n1", x: 140, y: 200 }, { id: "n2", x: 400, y: 200 }], edges: [["n1", "n2"]] },
      },
    ],
  };
}

beforeAll(async () => {
  await owner.connect();
  for (const t of ["map_versions", "floors", "zones"]) await owner.query(`CREATE TEMP TABLE bak_${t} AS SELECT * FROM ${t}`);
  await owner.query("DELETE FROM map_versions");
  const { rows } = await owner.query(
    `INSERT INTO stores (slug, name, status, search_text, updated_at) VALUES ($1, $2, 'draft', 'test', now()) RETURNING id`,
    [`map-test-${run}`, JSON.stringify({ uz: `Map test ${run}` })],
  );
  storeId = rows[0].id;
});

afterAll(async () => {
  await owner.query("DELETE FROM map_versions");
  if (storeId) await owner.query("DELETE FROM stores WHERE id = $1", [storeId]);
  for (const t of ["map_versions", "floors", "zones"]) await owner.query(`INSERT INTO ${t} SELECT * FROM bak_${t}`);
  await owner.end();
});

describe("map versions", () => {
  let draftId = "";

  it("only staff may open the editor; only editors may open a draft", async () => {
    expect(await getEditorState(tenant)).toBeNull();
    expect((await openDraft(analyst)).ok).toBe(false);
    const res = await openDraft(editor);
    expect(res.ok).toBe(true);
    if (res.ok) draftId = res.id;
    // A second open returns the same draft (one draft at a time).
    const again = await openDraft(boss);
    expect(again.ok && again.id).toBe(draftId);
  });

  it("saves with the revision the editor saw and refuses a stale or invalid save", async () => {
    const saved = await saveDraft(editor, draftId, 0, docWith(false));
    expect(saved).toEqual({ ok: true, revision: 1 });
    expect(await saveDraft(boss, draftId, 0, docWith(false))).toMatchObject({ ok: false, error: "stale" });
    expect(await saveDraft(editor, draftId, 1, { floors: [{ id: "x" }] })).toMatchObject({ ok: false, error: "invalid" });
    expect(await saveDraft(analyst, draftId, 1, docWith(false))).toMatchObject({ ok: false, error: "forbidden" });
  });

  it("keeps a derived floors/zones index of the draft", async () => {
    const { rows } = await owner.query("SELECT z.key, z.type FROM zones z WHERE z.map_version_id = $1", [draftId]);
    expect(rows).toEqual([{ key: "z1", type: "store" }]);
  });

  it("the public sees nothing of a draft", async () => {
    const floors = await withPublicDb((tx) => tx.floor.count());
    const zones = await withPublicDb((tx) => tx.zone.count());
    expect([floors, zones]).toEqual([0, 0]);
  });

  it("only the superadmin publishes; warnings need a note", async () => {
    expect(await publishDraft(editor, draftId, 1, "")).toMatchObject({ ok: false, error: "forbidden" });
    const noNote = await publishDraft(boss, draftId, 1, "");
    expect(noNote).toMatchObject({ ok: false, error: "noteRequired" });
    const check = await checkDraft(editor, draftId);
    expect(check.ok && check.issues.map((i) => i.code)).toEqual(["unlinkedStore"]);
    expect(await publishDraft(boss, draftId, 1, "Ijarachi hali tanlanmagan")).toEqual({ ok: true });
    expect(await saveDraft(editor, draftId, 1, docWith(true))).toMatchObject({ ok: false, error: "notDraft" });
  });

  it("after publishing, the public sees the floors and zones", async () => {
    const zones = await withPublicDb((tx) => tx.zone.findMany({ select: { key: true } }));
    expect(zones).toEqual([{ key: "z1" }]);
  });

  it("a new draft copies the published map; publishing it archives the old one", async () => {
    const res = await openDraft(editor);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const state = await getEditorState(editor);
    expect(state?.draft?.number).toBe(2);
    expect(state?.draft?.doc.floors[0].zones[0].id).toBe("z1");
    expect((await saveDraft(editor, res.id, 0, docWith(true))).ok).toBe(true);
    expect(await publishDraft(boss, res.id, 1, "")).toEqual({ ok: true });
    const versions = await listVersions(analyst);
    expect(versions?.map((v) => [v.number, v.status])).toEqual([
      [2, "published"],
      [1, "archived"],
    ]);
    const audit = await owner.query("SELECT action FROM audit_log WHERE entity = 'map' AND actor_id = ANY($1) ORDER BY id", [[boss.userId, editor.userId]]);
    expect(audit.rows.map((r) => r.action)).toEqual([
      "map.draft.open",
      "map.draft.save",
      "map.publish",
      "map.draft.open",
      "map.draft.save",
      "map.publish",
    ]);
  });

  it("the public map hides links to stores the public cannot see", async () => {
    const hidden = await getPublicMap();
    expect(hidden?.number).toBe(2);
    expect(hidden?.doc.floors[0].zones[0].storeId).toBeUndefined();
    expect(hidden?.stores).toEqual([]);
    expect(await storeOnMap(storeId)).toBeNull();
    await owner.query("UPDATE stores SET status = 'published' WHERE id = $1", [storeId]);
    try {
      const shown = await getPublicMap();
      expect(shown?.doc.floors[0].zones[0].storeId).toBe(storeId);
      expect(shown?.stores.map((x) => [x.id, x.productCount])).toEqual([[storeId, 0]]);
      expect(await storeOnMap(storeId)).toEqual({ floorKey: "f1" });
    } finally {
      await owner.query("UPDATE stores SET status = 'draft' WHERE id = $1", [storeId]);
    }
  });

  it("rolling back opens a draft from an older version", async () => {
    const versions = await listVersions(boss);
    const v1 = versions?.find((v) => v.number === 1);
    const res = await openDraft(boss, v1!.id);
    expect(res.ok).toBe(true);
    const state = await getEditorState(boss);
    expect(state?.draft?.number).toBe(3);
    expect(state?.draft?.doc.floors[0].zones[0].storeId).toBeNull();
    // A second rollback while that draft is open is refused, not silently ignored.
    expect(await openDraft(boss, v1!.id)).toMatchObject({ ok: false, error: "stale" });
  });
});

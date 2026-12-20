// Integration tests for screen ads and playlists (Stage 5 B; PRD F34, F36)
// against the local Postgres. Run with: npm run test:db
// What they protect:
//   * only staff with "screens: edit" upload and change ads; the bytes decide
//     picture or video, and a picture is stored as metadata-free WebP;
//   * a screen gets only its own playlist, in order, for its orientation, without
//     switched-off or ended ads (Stage 5 done criterion for revoked tokens is in
//     screens.db.test.ts);
//   * RLS: a device reads no other playlist and cannot choose its own playlist;
//   * Stage 5 B2 templates: a slot's seconds, hours and days and the playlist's
//     background reach the device; the device may read its own background ad
//     (and no other playlist's); a copy keeps the template but no screens.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SUPERADMIN_ACCESS, accessFor } from "@/lib/permissions";
import { createPlaylist, deleteAd, deletePlaylist, deviceFeed, duplicatePlaylist, getPlaylist, listAds, savePlaylist, setAdActive, setPlaylistScreens, updateAd, uploadAd } from "./ads";
import { prisma, withScreenDb } from "./db";
import { createScreen, newPairingCode, pairDevice, screenForToken, type DeviceScreen } from "./screens";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 6);
const users = { boss: `ab-${run}`, editor: `ae-${run}`, viewer: `av-${run}` };
const boss = { userId: users.boss, access: SUPERADMIN_ACCESS };
const editor = { userId: users.editor, access: accessFor("staff", { screens: "edit" }) };
const viewer = { userId: users.viewer, access: accessFor("staff", { screens: "view" }) };
const media = mkdtempSync(path.join(tmpdir(), "ads-test-"));
const storeId = randomUUID();

const png = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#b57900" } }).png().toBuffer();
/** Only the container header: the service sniffs, it does not decode videos. */
const mp4 = () => Buffer.concat([Buffer.from("\0\0\0\x20ftypisom\0\0\x02\0isomiso2mp41", "latin1"), Buffer.alloc(2048, 1)]);
const adForm = (over: Record<string, unknown> = {}) => ({ title: `Ad ${run}`, orientation: "portrait", durationS: "8", storeId: "", from: "", to: "", ...over });

async function device(name: string, orientation: "portrait" | "landscape"): Promise<DeviceScreen> {
  const s = await createScreen(boss, { name: `${name} ${run}`, kind: "display", orientation, zoneKey: "" });
  const code = await newPairingCode(boss, s.ok ? s.id : "");
  const pair = await pairDevice(code.ok ? code.code : "");
  return (await screenForToken(pair.ok ? pair.token : ""))!;
}

async function upload(buffer: Buffer, name: string, orientation = "portrait") {
  const r = await uploadAd(editor, buffer, { name: `${name}-${run}.bin`, orientation });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.id;
}

beforeAll(async () => {
  process.env.MEDIA_ROOT = media;
  await owner.connect();
  for (const id of Object.values(users)) {
    await owner.query(`INSERT INTO users (id, name, email, role, updated_at) VALUES ($1, $1, $2, 'tenant', now())`, [id, `${id}@test.local`]);
  }
  await owner.query(`INSERT INTO stores (id, slug, name, unit, status, updated_at) VALUES ($1, $2, $3, '214', 'published', now())`, [storeId, `ads-${run}`, { uz: `Sharq ${run}` }]);
});

afterAll(async () => {
  await owner.query("DELETE FROM ad_items WHERE title LIKE $1", [`%${run}%`]);
  // Screens first: unlinking a screen from a deleted playlist is a staff-only change (screens_guard).
  await owner.query("DELETE FROM screens WHERE name LIKE $1", [`% ${run}`]);
  await owner.query("DELETE FROM playlists WHERE name LIKE $1", [`%${run}%`]);
  await owner.query("DELETE FROM stores WHERE id = $1", [storeId]);
  await owner.query("DELETE FROM users WHERE id = ANY($1::text[])", [Object.values(users)]);
  await owner.end();
  await prisma.$disconnect();
  rmSync(media, { recursive: true, force: true, maxRetries: 3 });
});

describe("ads: upload and edit", () => {
  it("an editor uploads; a viewer only reads; the bytes decide what it is", async () => {
    expect(await uploadAd(viewer, await png(1080, 1920), { name: "x.png" })).toEqual({ ok: false, errors: { _form: "forbidden" } });
    const picture = await upload(await png(1920, 1080), "wide");
    const video = await upload(mp4(), "clip", "landscape");
    const ads = await listAds(viewer);
    expect(ads?.find((a) => a.id === picture)).toMatchObject({ kind: "image", orientation: "landscape", phase: "running", title: `wide-${run}` });
    expect(ads?.find((a) => a.id === video)).toMatchObject({ kind: "video", orientation: "landscape" });
    expect(existsSync(path.join(media, "public", "a", `${picture}.webp`))).toBe(true);
    const meta = await sharp(readFileSync(path.join(media, "public", "a", `${picture}.webp`))).metadata();
    expect([meta.format, meta.width, meta.exif]).toEqual(["webp", 1920, undefined]);
    expect(await uploadAd(editor, Buffer.from("<html>not a picture</html>"), {})).toEqual({ ok: false, errors: { file: "mediaFormat" } });
    expect(await uploadAd(editor, await png(400, 300), {})).toEqual({ ok: false, errors: { file: "imageTooSmall" } });
  });

  it("edit: store and dates; a picture keeps the orientation of its pixels", async () => {
    const id = await upload(await png(1080, 1920), "tall");
    expect(await updateAd(viewer, id, adForm())).toEqual({ ok: false, errors: { _form: "forbidden" } });
    expect(await updateAd(editor, id, adForm({ storeId: randomUUID() }))).toEqual({ ok: false, errors: { storeId: "invalid" } });
    expect(await updateAd(editor, id, adForm({ orientation: "landscape", storeId, from: "2026-12-01", to: "2026-12-31" }))).toEqual({ ok: true, id });
    const ad = (await listAds(editor, new Date("2026-12-20T12:00:00Z")))?.find((a) => a.id === id);
    expect(ad).toMatchObject({ orientation: "portrait", storeId, durationS: 8, phase: "running" });
  });
});

describe("ads: playlists and the device feed", () => {
  it("a screen plays its own playlist in order, its orientation only, nothing off or ended", async () => {
    const tall = await upload(await png(1080, 1920), "p1");
    const tall2 = await upload(await png(1080, 1920), "p2");
    const wide = await upload(await png(1920, 1080), "l1");
    const off = await upload(await png(1080, 1920), "off");
    const ended = await upload(await png(1080, 1920), "ended");
    await updateAd(editor, tall2, adForm({ storeId }));
    await setAdActive(editor, off, false);
    await updateAd(editor, ended, adForm({ from: "2020-01-01", to: "2020-01-31" }));
    const p = await createPlaylist(editor, { name: `Kunduzgi ${run}` });
    const pid = p.ok ? p.id : "";
    expect(await savePlaylist(viewer, pid, { name: `Kunduzgi ${run}`, adIds: [tall] })).toEqual({ ok: false, errors: { _form: "forbidden" } });
    expect(await savePlaylist(editor, pid, { name: `Kunduzgi ${run}`, adIds: [tall2, wide, off, ended, tall, tall2] })).toEqual({ ok: true, id: pid });

    const portrait = await device("Kiosk", "portrait");
    const landscape = await device("TV", "landscape");
    expect((await deviceFeed(portrait, "uz")).items).toEqual([]);
    expect(await setPlaylistScreens(editor, pid, [portrait.id, landscape.id])).toEqual({ ok: true, id: pid });

    const feed = await deviceFeed(portrait, "uz");
    expect(feed.items.map((i) => i.adId)).toEqual([tall2, tall, tall2]);
    expect(feed.items[0]).toMatchObject({ kind: "image", url: `/media/a/${tall2}.webp`, durationS: 8, caption: { store: `Sharq ${run}`, unit: "214" } });
    expect(feed.version).toMatch(/^[0-9a-f]{16}$/);
    expect((await deviceFeed(landscape, "uz")).items.map((i) => i.adId)).toEqual([wide]);

    // The group shrinks: the TV plays nothing; the feed of the kiosk changes version when an ad goes.
    await setPlaylistScreens(editor, pid, [portrait.id]);
    expect((await deviceFeed(landscape, "uz")).items).toEqual([]);
    await deleteAd(editor, tall);
    const after = await deviceFeed(portrait, "uz");
    expect(after.items.map((i) => i.adId)).toEqual([tall2, tall2]);
    expect(after.version).not.toBe(feed.version);
    expect(existsSync(path.join(media, "public", "a", `${tall}.webp`))).toBe(false);

    await deletePlaylist(editor, pid);
    expect((await deviceFeed(portrait, "uz")).items).toEqual([]);
  });

  it("RLS: a device reads no other playlist and cannot pick one", async () => {
    const ad = await upload(await png(1080, 1920), "secret");
    const p = await createPlaylist(editor, { name: `Boshqa ${run}` });
    const pid = p.ok ? p.id : "";
    await savePlaylist(editor, pid, { name: `Boshqa ${run}`, adIds: [ad] });
    const kiosk = await device("Lift", "portrait");
    const seen = await withScreenDb(kiosk.id, async (tx) => [await tx.playlist.count({ where: { id: pid } }), await tx.playlistItem.count({ where: { playlistId: pid } }), await tx.adItem.count({ where: { id: ad } })]);
    expect(seen).toEqual([0, 0, 0]);
    await expect(withScreenDb(kiosk.id, (tx) => tx.screen.update({ where: { id: kiosk.id }, data: { playlistId: pid } }))).rejects.toThrow();
  });

  it("templates: slot seconds, hours and days, background, background ad, copy", async () => {
    const pic = await upload(await png(1080, 1920), "tpl");
    const clip = await upload(mp4(), "bg", "landscape");
    const other = await upload(await png(1080, 1920), "otherbg");
    const p = await createPlaylist(editor, { name: `Shablon ${run}` });
    const pid = p.ok ? p.id : "";
    const slots = [
      { adId: pic, durationS: 6, from: "08:00", to: "12:00", days: 0b0011111 },
      { adId: pic, durationS: null, from: "22:00", to: "02:00", days: 1 << 4 },
    ];
    expect(await savePlaylist(editor, pid, { name: `Shablon ${run}`, background: "#102030", backgroundAdId: randomUUID(), slots })).toEqual({
      ok: false,
      errors: { backgroundAdId: "invalid" },
    });
    expect(await savePlaylist(editor, pid, { name: `Shablon ${run}`, slots: [{ adId: pic, from: "08:00" }] })).toEqual({ ok: false, errors: { "slots.0": "timeBoth" } });
    expect(await savePlaylist(editor, pid, { name: `Shablon ${run}`, background: "#102030", backgroundAdId: clip, slots })).toEqual({ ok: true, id: pid });
    expect(await getPlaylist(viewer, pid)).toMatchObject({
      background: "#102030",
      backgroundAdId: clip,
      slots: [
        { adId: pic, durationS: 6, fromMin: 480, toMin: 720, days: 31 },
        { adId: pic, durationS: null, fromMin: 1320, toMin: 120, days: 16 },
      ],
    });

    const kiosk = await device("Shablon", "portrait");
    await setPlaylistScreens(editor, pid, [kiosk.id]);
    const feed = await deviceFeed(kiosk, "uz");
    expect(feed.background).toBe("#102030");
    // A landscape video can be the background of a portrait screen: it is cropped to fill.
    expect(feed.backdrop).toEqual({ kind: "video", url: `/media/a/${clip}.mp4` });
    expect(feed.items.map((i) => [i.durationS, i.fromMin, i.toMin, i.days])).toEqual([
      [6, 480, 720, 31],
      [10, 1320, 120, 16],
    ]);
    // RLS: the device reads its own background ad, not another playlist's.
    const q = await createPlaylist(editor, { name: `Begona ${run}` });
    await savePlaylist(editor, q.ok ? q.id : "", { name: `Begona ${run}`, backgroundAdId: other });
    const seen = await withScreenDb(kiosk.id, async (tx) => [await tx.adItem.count({ where: { id: clip } }), await tx.adItem.count({ where: { id: other } })]);
    expect(seen).toEqual([1, 0]);
    // A switched-off background leaves the colour only.
    await setAdActive(editor, clip, false);
    const plain = await deviceFeed(kiosk, "uz");
    expect([plain.backdrop, plain.version === feed.version]).toEqual([null, false]);

    // The copy: same template, new name, no screens; the original keeps its screen.
    expect(await duplicatePlaylist(viewer, pid, "nusxa")).toEqual({ ok: false, errors: { _form: "forbidden" } });
    const copy = await duplicatePlaylist(editor, pid, "nusxa");
    const cid = copy.ok ? copy.id : "";
    expect(await getPlaylist(editor, cid)).toMatchObject({
      name: `Shablon ${run} (nusxa)`,
      background: "#102030",
      backgroundAdId: clip,
      slots: [
        { adId: pic, durationS: 6, fromMin: 480, toMin: 720, days: 31 },
        { adId: pic, durationS: null, fromMin: 1320, toMin: 120, days: 16 },
      ],
    });
    const screens = (await getPlaylist(editor, cid))!.screens;
    expect(screens.find((s) => s.id === kiosk.id)?.playlistId).toBe(pid);
  });
});

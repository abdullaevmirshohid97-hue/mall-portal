// Unit tests for screen ad rules (Stage 5 B). What they protect:
//   * only real MP4/WebM containers count as video (the file name is never trusted);
//   * served ad paths cannot reach other files;
//   * ad dates are whole Tashkent days, optional, and in order;
//   * the device drops an ad on time even when it is offline.
import { describe, expect, it } from "vitest";
import { adPhase, orientationOf, parseAdInput, parseAdMediaPath, parsePlaylistInput, playable, sniffVideo, type FeedItem } from "./ads";

const bytes = (head: number[] | string, size = 32) => {
  const b = new Uint8Array(size);
  const src = typeof head === "string" ? [...head].map((c) => c.charCodeAt(0)) : head;
  b.set(src);
  return b;
};

describe("sniffVideo", () => {
  it("knows MP4 by its ftyp box and brand, WebM by EBML + doc type", () => {
    expect(sniffVideo(bytes("\0\0\0\x20ftypisom"))).toBe("mp4");
    expect(sniffVideo(bytes("\0\0\0\x18ftypmp42"))).toBe("mp4");
    expect(sniffVideo(bytes([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x84, ..."webm"].map((x) => (typeof x === "string" ? x.charCodeAt(0) : x))))).toBe("webm");
  });
  it("refuses QuickTime, Matroska that is not WebM, pictures and short files", () => {
    expect(sniffVideo(bytes("\0\0\0\x14ftypqt  "))).toBeNull();
    expect(sniffVideo(bytes([0x1a, 0x45, 0xdf, 0xa3, ..."matroska"].map((x) => (typeof x === "string" ? x.charCodeAt(0) : x))))).toBeNull();
    expect(sniffVideo(bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBeNull();
    expect(sniffVideo(new Uint8Array(8))).toBeNull();
  });
});

describe("parseAdMediaPath", () => {
  const id = "0b7c3a8e-1f2d-4c5b-9a6e-7d8f9a0b1c2d";
  it("accepts a/<uuid>.webp|mp4|webm with its type", () => {
    expect(parseAdMediaPath(["a", `${id}.webp`])).toEqual({ file: `${id}.webp`, type: "image/webp" });
    expect(parseAdMediaPath(["a", `${id}.mp4`])).toEqual({ file: `${id}.mp4`, type: "video/mp4" });
  });
  it("refuses other folders, names and traversal", () => {
    expect(parseAdMediaPath(["p", `${id}.webp`])).toBeNull();
    expect(parseAdMediaPath(["a", "..", "secret.webp"])).toBeNull();
    expect(parseAdMediaPath(["a", `${id}.mov`])).toBeNull();
    expect(parseAdMediaPath(["a", `../${id}.mp4`])).toBeNull();
  });
});

describe("parseAdInput", () => {
  const base = { title: "Yozgi chegirma", orientation: "portrait", durationS: "10", storeId: "", from: "", to: "" };
  it("dates are optional and whole Tashkent days; the last day is included", () => {
    const r = parseAdInput({ ...base, from: "2026-12-20", to: "2026-12-31" });
    expect(r.ok && r.value.startsAt?.toISOString()).toBe("2026-12-19T19:00:00.000Z");
    expect(r.ok && r.value.endsAt?.toISOString()).toBe("2026-12-31T19:00:00.000Z");
    const open = parseAdInput(base);
    expect(open.ok && [open.value.startsAt, open.value.endsAt, open.value.storeId]).toEqual([null, null, null]);
  });
  it("refuses a missing title, a bad duration and dates out of order", () => {
    expect(parseAdInput({ ...base, title: " " })).toEqual({ ok: false, errors: { title: "required" } });
    expect(parseAdInput({ ...base, durationS: "2" })).toMatchObject({ ok: false, errors: { durationS: "durationRange" } });
    expect(parseAdInput({ ...base, durationS: "121" })).toMatchObject({ ok: false, errors: { durationS: "durationRange" } });
    expect(parseAdInput({ ...base, from: "2026-12-20", to: "2026-12-19" })).toEqual({ ok: false, errors: { to: "dateOrder" } });
    expect(parseAdInput({ ...base, from: "2026-02-30" })).toEqual({ ok: false, errors: { from: "dateInvalid" } });
    expect(parseAdInput({ ...base, storeId: "nope" })).toMatchObject({ ok: false, errors: { storeId: "invalid" } });
  });
});

describe("playlists and schedule", () => {
  it("a playlist keeps order and repeats, and needs a name", () => {
    const a = "0b7c3a8e-1f2d-4c5b-9a6e-7d8f9a0b1c2d";
    const b = "1b7c3a8e-1f2d-4c5b-9a6e-7d8f9a0b1c2d";
    expect(parsePlaylistInput({ name: "Kunduzgi", adIds: [b, a, b] })).toEqual({ ok: true, value: { name: "Kunduzgi", adIds: [b, a, b] } });
    expect(parsePlaylistInput({ name: "", adIds: [] })).toEqual({ ok: false, errors: { name: "required" } });
  });
  it("adPhase and playable", () => {
    const now = new Date("2026-12-20T12:00:00Z");
    expect(adPhase({ active: false, startsAt: null, endsAt: null }, now)).toBe("off");
    expect(adPhase({ active: true, startsAt: new Date("2026-12-21T00:00:00Z"), endsAt: null }, now)).toBe("scheduled");
    expect(adPhase({ active: true, startsAt: null, endsAt: now }, now)).toBe("ended");
    expect(adPhase({ active: true, startsAt: null, endsAt: null }, now)).toBe("running");
    const item = (key: string, startsAt: string | null, endsAt: string | null): FeedItem => ({ key, adId: key, kind: "image", url: "", durationS: 5, startsAt, endsAt, caption: null });
    const list = [item("a", null, null), item("b", "2026-12-21T00:00:00Z", null), item("c", null, "2026-12-20T12:00:00Z"), item("d", "2026-12-20T00:00:00Z", "2026-12-21T00:00:00Z")];
    expect(playable(list, now).map((i) => i.key)).toEqual(["a", "d"]);
  });
  it("orientation of a picture comes from its pixels", () => {
    expect(orientationOf(1920, 1080)).toBe("landscape");
    expect(orientationOf(1080, 1920)).toBe("portrait");
    expect(orientationOf(1000, 1000)).toBe("portrait");
  });
});

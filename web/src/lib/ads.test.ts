// Unit tests for screen ad rules (Stage 5 B). What they protect:
//   * only real MP4/WebM containers count as video (the file name is never trusted);
//   * served ad paths cannot reach other files;
//   * ad dates are whole Tashkent days, optional, and in order;
//   * the device drops an ad on time even when it is offline.
import { describe, expect, it } from "vitest";
import { ALL_DAYS, adPhase, inWindow, isAsleep, parseSleepHours, screenTheme, mallClock, orientationOf, parseAdInput, parseAdMediaPath, parsePlaylistInput, parseTime, playable, sniffVideo, timeText, type FeedItem } from "./ads";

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
    const plain = (adId: string) => ({ adId, durationS: null, fromMin: null, toMin: null, days: ALL_DAYS });
    expect(parsePlaylistInput({ name: "Kunduzgi", adIds: [b, a, b] })).toEqual({
      ok: true,
      value: { name: "Kunduzgi", slots: [plain(b), plain(a), plain(b)], background: "#000000", backgroundAdId: null },
    });
    expect(parsePlaylistInput({ name: "", adIds: [] })).toEqual({ ok: false, errors: { name: "required" } });
  });
  it("a template slot has its own seconds, hours and days; mistakes point at the row", () => {
    const a = "0b7c3a8e-1f2d-4c5b-9a6e-7d8f9a0b1c2d";
    const ok = parsePlaylistInput({
      name: "Kun jadvali",
      background: "#1A2B3C",
      backgroundAdId: a.toUpperCase(),
      slots: [
        { adId: a, durationS: 7, from: "08:00", to: "12:30", days: 0b0011111 },
        { adId: a, durationS: null, from: "22:00", to: "02:00" },
        { adId: a },
      ],
    });
    expect(ok).toEqual({
      ok: true,
      value: {
        name: "Kun jadvali",
        background: "#1a2b3c",
        backgroundAdId: a,
        slots: [
          { adId: a, durationS: 7, fromMin: 480, toMin: 750, days: 31 },
          { adId: a, durationS: null, fromMin: 1320, toMin: 120, days: ALL_DAYS },
          { adId: a, durationS: null, fromMin: null, toMin: null, days: ALL_DAYS },
        ],
      },
    });
    const bad = (slot: object) => parsePlaylistInput({ name: "X", slots: [{ adId: a }, { adId: a, ...slot }] });
    expect(bad({ durationS: 2 })).toEqual({ ok: false, errors: { "slots.1": "durationRange" } });
    expect(bad({ from: "24:00", to: "01:00" })).toEqual({ ok: false, errors: { "slots.1": "timeInvalid" } });
    expect(bad({ from: "08:00" })).toEqual({ ok: false, errors: { "slots.1": "timeBoth" } });
    expect(bad({ from: "08:00", to: "08:00" })).toEqual({ ok: false, errors: { "slots.1": "timeSame" } });
    expect(bad({ days: 0 })).toEqual({ ok: false, errors: { "slots.1": "daysNone" } });
    expect(bad({ adId: "nope" })).toEqual({ ok: false, errors: { "slots.1": "invalid" } });
    expect(parsePlaylistInput({ name: "X", background: "red" })).toEqual({ ok: false, errors: { background: "colorInvalid" } });
  });
  it("time helpers and the Tashkent clock", () => {
    expect(parseTime("08:30")).toBe(510);
    expect(parseTime("8:30")).toBeNull();
    expect(timeText(510)).toBe("08:30");
    expect(timeText(0)).toBe("00:00");
    // 2026-12-20 is a Sunday; 19:30 UTC is 00:30 on Monday in Tashkent.
    expect(mallClock(new Date("2026-12-20T12:00:00Z"))).toEqual({ minute: 17 * 60, day: 6 });
    expect(mallClock(new Date("2026-12-20T19:30:00Z"))).toEqual({ minute: 30, day: 0 });
  });
  it("a slot plays only in its hours and on its days (an overnight window belongs to its first day)", () => {
    const at = (iso: string) => new Date(iso);
    const morning = { fromMin: 480, toMin: 720, days: ALL_DAYS }; // 08:00–12:00
    expect(inWindow(morning, at("2026-12-21T03:00:00Z"))).toBe(true); // Mon 08:00
    expect(inWindow(morning, at("2026-12-21T07:00:00Z"))).toBe(false); // Mon 12:00, the end is not included
    expect(inWindow(morning, at("2026-12-21T02:59:00Z"))).toBe(false); // Mon 07:59
    const weekdays = { fromMin: null, toMin: null, days: 0b0011111 };
    expect(inWindow(weekdays, at("2026-12-25T10:00:00Z"))).toBe(true); // Friday
    expect(inWindow(weekdays, at("2026-12-26T10:00:00Z"))).toBe(false); // Saturday
    const fridayNight = { fromMin: 1320, toMin: 120, days: 1 << 4 }; // Fri 22:00–02:00
    expect(inWindow(fridayNight, at("2026-12-25T17:30:00Z"))).toBe(true); // Fri 22:30
    expect(inWindow(fridayNight, at("2026-12-25T20:30:00Z"))).toBe(true); // Sat 01:30, still Friday's night
    expect(inWindow(fridayNight, at("2026-12-25T21:00:00Z"))).toBe(false); // Sat 02:00
    expect(inWindow(fridayNight, at("2026-12-26T17:30:00Z"))).toBe(false); // Sat 22:30
    expect(inWindow(fridayNight, at("2026-12-25T10:00:00Z"))).toBe(false); // Fri 15:00
  });
  it("adPhase and playable", () => {
    const now = new Date("2026-12-20T12:00:00Z");
    expect(adPhase({ active: false, startsAt: null, endsAt: null }, now)).toBe("off");
    expect(adPhase({ active: true, startsAt: new Date("2026-12-21T00:00:00Z"), endsAt: null }, now)).toBe("scheduled");
    expect(adPhase({ active: true, startsAt: null, endsAt: now }, now)).toBe("ended");
    expect(adPhase({ active: true, startsAt: null, endsAt: null }, now)).toBe("running");
    const item = (key: string, startsAt: string | null, endsAt: string | null, fromMin: number | null = null, toMin: number | null = null): FeedItem => ({
      key,
      adId: key,
      kind: "image",
      url: "",
      durationS: 5,
      fromMin,
      toMin,
      days: ALL_DAYS,
      startsAt,
      endsAt,
      caption: null,
    });
    const list = [
      item("a", null, null),
      item("b", "2026-12-21T00:00:00Z", null),
      item("c", null, "2026-12-20T12:00:00Z"),
      item("d", "2026-12-20T00:00:00Z", "2026-12-21T00:00:00Z"),
      item("e", null, null, 16 * 60, 18 * 60), // 16:00–18:00, now is 17:00 in Tashkent
      item("f", null, null, 8 * 60, 12 * 60),
    ];
    expect(playable(list, now).map((i) => i.key)).toEqual(["a", "d", "e"]);
  });
  it("orientation of a picture comes from its pixels", () => {
    expect(orientationOf(1920, 1080)).toBe("landscape");
    expect(orientationOf(1080, 1920)).toBe("portrait");
    expect(orientationOf(1000, 1000)).toBe("portrait");
  });
});

describe("night hours and theme", () => {
  it("sleep hours come from SCREEN_SLEEP_HOURS, default 23:00-08:00, 'off' = never", () => {
    expect(parseSleepHours(undefined)).toEqual({ fromMin: 1380, toMin: 480 });
    expect(parseSleepHours("22:30-09:00")).toEqual({ fromMin: 1350, toMin: 540 });
    expect(parseSleepHours("off")).toBeNull();
    expect(parseSleepHours("nonsense")).toEqual({ fromMin: 1380, toMin: 480 });
  });
  it("a screen sleeps in the window on the Tashkent clock, past midnight too", () => {
    const w = parseSleepHours(undefined);
    expect(isAsleep(w, new Date("2026-12-20T18:30:00Z"))).toBe(true); // 23:30
    expect(isAsleep(w, new Date("2026-12-20T02:59:00Z"))).toBe(true); // 07:59
    expect(isAsleep(w, new Date("2026-12-20T03:00:00Z"))).toBe(false); // 08:00
    expect(isAsleep(null, new Date("2026-12-20T18:30:00Z"))).toBe(false);
  });
  it("night theme 18:00-05:59 Tashkent, whatever the device's zone", () => {
    expect(screenTheme(new Date("2026-12-20T12:59:00Z"))).toBe("day"); // 17:59
    expect(screenTheme(new Date("2026-12-20T13:00:00Z"))).toBe("night"); // 18:00
    expect(screenTheme(new Date("2026-12-20T01:00:00Z"))).toBe("day"); // 06:00
  });
});

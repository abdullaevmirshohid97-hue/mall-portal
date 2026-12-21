// The device cookie is renewed while a screen stays paired (Codex review of
// PR #5): without it the browser drops the cookie after ~400 days and a screen
// that is still paired falls back to the pairing page.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SCREEN_COOKIE, SCREEN_COOKIE_MAX_AGE_S } from "@/lib/screens";

const jar = { get: vi.fn(), set: vi.fn() };
vi.mock("next/headers", () => ({ cookies: async () => jar }));
const screenForToken = vi.fn();
vi.mock("@/server/screens", () => ({ screenForToken: (t: unknown) => screenForToken(t) }));
vi.mock("@/server/ads", () => ({ deviceFeed: async () => ({ items: [] }) }));

const token = "a".repeat(43);
const paired = { id: "s1", name: "Kiosk", kind: "kiosk", orientation: "portrait" };

beforeEach(() => {
  jar.get.mockReset();
  jar.set.mockReset();
  screenForToken.mockReset();
});

describe("screen device cookie", () => {
  for (const [name, call] of [
    ["state", async () => (await import("./state/route")).GET()],
    ["playlist", async () => (await import("./playlist/route")).GET(new Request("https://ekran.example/api/screen/playlist?locale=uz"))],
  ] as const) {
    it(`${name}: a paired device gets its cookie renewed for the full term`, async () => {
      jar.get.mockReturnValue({ value: token });
      screenForToken.mockResolvedValue(paired);
      expect((await call()).status).toBe(200);
      expect(jar.set).toHaveBeenCalledWith(SCREEN_COOKIE, token, expect.objectContaining({ maxAge: SCREEN_COOKIE_MAX_AGE_S, secure: true, httpOnly: true, path: "/" }));
    });

    it(`${name}: an unpaired or revoked device gets no cookie`, async () => {
      jar.get.mockReturnValue({ value: token });
      screenForToken.mockResolvedValue(null);
      expect((await call()).status).toBe(401);
      expect(jar.set).not.toHaveBeenCalled();
    });
  }
});

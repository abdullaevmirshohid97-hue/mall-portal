import { describe, expect, it } from "vitest";
import { LINK_TOKEN, inviteState, parseInviteInput, parseNewPassword } from "./invite";

const roleId = "0b279b64-0000-4000-8000-000000000001";

describe("parseInviteInput", () => {
  it("lower-cases and trims the email and name", () => {
    expect(parseInviteInput({ email: "  Ali@Mall.UZ ", name: " Ali ", roleId })).toEqual({
      ok: true,
      value: { email: "ali@mall.uz", name: "Ali", roleId },
    });
  });

  it("names what is wrong", () => {
    expect(parseInviteInput({ email: "not-an-email", name: "", roleId: "x" })).toEqual({
      ok: false,
      errors: { email: "emailInvalid", name: "required", roleId: "invalid" },
    });
  });
});

describe("parseNewPassword", () => {
  const good = "long enough pass";
  it("needs 12–128 characters typed the same twice", () => {
    expect(parseNewPassword("short", "short")).toEqual({ ok: false, errors: { password: "short" } });
    expect(parseNewPassword("x".repeat(129), "x".repeat(129))).toEqual({ ok: false, errors: { password: "tooLong" } });
    expect(parseNewPassword(good, good.toUpperCase())).toEqual({ ok: false, errors: { confirm: "mismatch" } });
    expect(parseNewPassword(good, good)).toEqual({ ok: true, value: good });
    expect(parseNewPassword(undefined, undefined).ok).toBe(false);
  });
});

describe("inviteState and token format", () => {
  const now = new Date("2026-12-15T12:00:00Z");
  const base = { expiresAt: new Date("2026-12-16T12:00:00Z"), acceptedAt: null, revokedAt: null };

  it("is open until it expires, then expired; accepted and revoked win", () => {
    expect(inviteState(base, now)).toBe("open");
    expect(inviteState({ ...base, expiresAt: now }, now)).toBe("expired");
    expect(inviteState({ ...base, acceptedAt: now }, now)).toBe("accepted");
    expect(inviteState({ ...base, revokedAt: now }, now)).toBe("revoked");
  });

  it("accepts only a 43-character base64url token", () => {
    expect(LINK_TOKEN.test("a".repeat(43))).toBe(true);
    expect(LINK_TOKEN.test("a".repeat(42))).toBe(false);
    expect(LINK_TOKEN.test("a".repeat(42) + "/")).toBe(false);
  });
});

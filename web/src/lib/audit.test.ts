import { describe, expect, it } from "vitest";
import { auditQuery, parseAuditFilter, snapshot, tashkentDayStart } from "./audit";

describe("parseAuditFilter", () => {
  it("keeps well-formed values", () => {
    const f = parseAuditFilter({
      entity: "store",
      action: "Store.Update",
      actor: "u_123-ab",
      store: "9A3B1B08-276C-4004-B93D-A2BC53B31F9B",
      from: "2026-12-01",
      to: "2026-12-20",
      before: "1234",
    });
    expect(f).toEqual({
      entity: "store",
      action: "store.update",
      actor: "u_123-ab",
      store: "9a3b1b08-276c-4004-b93d-a2bc53b31f9b",
      from: "2026-12-01",
      to: "2026-12-20",
      before: BigInt(1234),
    });
  });

  it("ignores anything malformed (it never reaches a query)", () => {
    const f = parseAuditFilter({ entity: "store; drop", action: "a'b", actor: "x".repeat(80), store: "nope", from: "2026-13-40", to: "yesterday", before: "-1" });
    expect(f).toEqual({ entity: null, action: null, actor: null, store: null, from: null, to: null, before: null });
    expect(parseAuditFilter({ before: "9".repeat(30) }).before).toBeNull();
    expect(parseAuditFilter({ entity: ["product", "store"] }).entity).toBe("product");
  });

  it("swaps a reversed date range", () => {
    const f = parseAuditFilter({ from: "2026-12-20", to: "2026-12-01" });
    expect([f.from, f.to]).toEqual(["2026-12-01", "2026-12-20"]);
  });
});

describe("helpers", () => {
  it("builds the query back, without empty values", () => {
    expect(auditQuery(parseAuditFilter({ entity: "map", before: "10" }), { verify: "1" })).toBe("?entity=map&before=10&verify=1");
    expect(auditQuery(parseAuditFilter({}))).toBe("");
  });

  it("a Tashkent day starts at 19:00 UTC the day before", () => {
    expect(tashkentDayStart("2026-12-20").toISOString()).toBe("2026-12-19T19:00:00.000Z");
  });

  it("hides secret-like values (review L3)", () => {
    const out = snapshot({ email: "a@b.uz", tokenHash: "abc123", nested: { codeHash: "x", passwordHash: "y" } });
    expect(out).toContain("a@b.uz");
    expect(out).not.toMatch(/abc123|"x"|"y"/);
    expect(out).toContain("[hidden]");
  });

  it("cuts long snapshots", () => {
    expect(snapshot(null)).toBe("");
    expect(snapshot({ a: "x".repeat(50) }, 20)).toMatch(/…$/);
  });
});

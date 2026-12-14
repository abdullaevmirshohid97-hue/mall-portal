import { describe, expect, it } from "vitest";
import { toPgUuidArray } from "./db-context";

describe("toPgUuidArray", () => {
  it("formats a Postgres array literal", () => {
    expect(toPgUuidArray([])).toBe("{}");
    expect(
      toPgUuidArray(["0b1f7c1e-2f7a-4c55-9d3e-6a1b2c3d4e5f", "11111111-2222-4333-8444-555555555555"]),
    ).toBe("{0b1f7c1e-2f7a-4c55-9d3e-6a1b2c3d4e5f,11111111-2222-4333-8444-555555555555}");
  });

  it("rejects values that could change the literal", () => {
    expect(() => toPgUuidArray(["x}"])).toThrow();
    expect(() => toPgUuidArray(["0b1f7c1e-2f7a-4c55-9d3e-6a1b2c3d4e5f,evil"])).toThrow();
  });
});

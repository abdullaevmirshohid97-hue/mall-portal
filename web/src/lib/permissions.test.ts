import { describe, expect, it } from "vitest";
import { canCatalog, canMap } from "./permissions";

describe("canCatalog", () => {
  it("lets the superadmin do everything", () => {
    expect(["view", "edit", "delete", "permissions"].every((a) => canCatalog("superadmin", a as never))).toBe(true);
  });

  it("lets the content manager edit but not delete", () => {
    expect(canCatalog("content_manager", "edit")).toBe(true);
    expect(canCatalog("content_manager", "delete")).toBe(false);
  });

  it("lets only the superadmin change a store's permission matrix", () => {
    expect(canCatalog("superadmin", "permissions")).toBe(true);
    expect(canCatalog("content_manager", "permissions")).toBe(false);
    expect(canCatalog("analyst", "permissions")).toBe(false);
  });

  it("keeps the analyst read-only", () => {
    expect(canCatalog("analyst", "view")).toBe(true);
    expect(canCatalog("analyst", "edit")).toBe(false);
  });

  it("denies tenants and unknown roles", () => {
    expect(canCatalog("tenant", "view")).toBe(false);
    expect(canCatalog("", "view")).toBe(false);
    expect(canCatalog("__proto__", "view")).toBe(false);
  });
});

describe("canMap", () => {
  it("superadmin and content manager edit the draft; only the superadmin publishes (#66)", () => {
    expect(canMap("superadmin", "publish")).toBe(true);
    expect(canMap("content_manager", "edit")).toBe(true);
    expect(canMap("content_manager", "publish")).toBe(false);
    expect(canMap("analyst", "view")).toBe(true);
    expect(canMap("analyst", "edit")).toBe(false);
    expect(canMap("tenant", "view")).toBe(false);
    expect(canMap("__proto__", "view")).toBe(false);
  });
});

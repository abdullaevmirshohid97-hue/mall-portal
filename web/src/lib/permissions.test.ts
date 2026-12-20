import { describe, expect, it } from "vitest";
import {
  BUILTIN_ROLES,
  NO_ACCESS,
  SUPERADMIN_ACCESS,
  accessFor,
  canCatalog,
  canManageStaff,
  canMap,
  canPromotions,
  canReview,
  hasAnySection,
  parseSections,
} from "./permissions";

const editor = accessFor("staff", BUILTIN_ROLES.content_manager);
const analyst = accessFor("staff", BUILTIN_ROLES.analyst);
const tenant = accessFor("tenant", BUILTIN_ROLES.content_manager);

describe("accessFor", () => {
  it("gives the superadmin everything, whatever the sections say", () => {
    expect(accessFor("superadmin", { catalog: "none" })).toBe(SUPERADMIN_ACCESS);
  });

  it("reads a staff member's rights from the role only", () => {
    expect(editor.sections).toEqual({ catalog: "edit", moderation: "edit", map: "edit", promotions: "edit", screens: "none", analytics: "none" });
    expect(editor.superadmin).toBe(false);
  });

  it("promotions are their own section: a catalog editor without it cannot make mall codes", () => {
    const catalogOnly = accessFor("staff", { catalog: "edit", promotions: "view" });
    expect(canPromotions(catalogOnly, "view")).toBe(true);
    expect(canPromotions(catalogOnly, "edit")).toBe(false);
    expect(canPromotions(editor, "delete")).toBe(false);
  });

  it("gives tenants, unknown kinds and missing sessions nothing, even with sections", () => {
    expect(tenant).toBe(NO_ACCESS);
    expect(accessFor("content_manager", BUILTIN_ROLES.content_manager)).toBe(NO_ACCESS);
    expect(accessFor(undefined, undefined)).toBe(NO_ACCESS);
  });
});

describe("parseSections", () => {
  it("turns bad values, unknown sections and junk into 'none' (a typo grants nothing)", () => {
    expect(parseSections({ catalog: "edit", map: "admin", staff: "edit", moderation: 2 })).toEqual({
      catalog: "edit",
      moderation: "none",
      map: "none",
      promotions: "none",
      screens: "none",
      analytics: "none",
    });
    expect(parseSections(null)).toEqual({ catalog: "none", moderation: "none", map: "none", promotions: "none", screens: "none", analytics: "none" });
    expect(parseSections(["edit"])).toEqual({ catalog: "none", moderation: "none", map: "none", promotions: "none", screens: "none", analytics: "none" });
  });

  it("ignores inherited keys", () => {
    const sneaky = Object.create({ catalog: "edit" });
    expect(parseSections(sneaky).catalog).toBe("none");
    expect(parseSections(JSON.parse('{"__proto__": {"catalog": "edit"}}')).catalog).toBe("none");
  });
});

describe("canCatalog", () => {
  it("lets the superadmin do everything", () => {
    expect(["view", "edit", "delete", "permissions"].every((a) => canCatalog(SUPERADMIN_ACCESS, a as never))).toBe(true);
  });

  it("lets a role with catalog 'edit' edit, but never delete or change the permission matrix", () => {
    expect(canCatalog(editor, "edit")).toBe(true);
    expect(canCatalog(editor, "delete")).toBe(false);
    expect(canCatalog(editor, "permissions")).toBe(false);
    const allEdit = accessFor("staff", { catalog: "edit", moderation: "edit", map: "edit" });
    expect(canCatalog(allEdit, "delete")).toBe(false);
  });

  it("keeps a 'view' role read-only", () => {
    expect(canCatalog(analyst, "view")).toBe(true);
    expect(canCatalog(analyst, "edit")).toBe(false);
  });

  it("denies tenants", () => {
    expect(canCatalog(tenant, "view")).toBe(false);
  });
});

describe("canReview", () => {
  it("needs moderation 'edit'; the built-in analyst cannot review", () => {
    expect(canReview(editor)).toBe(true);
    expect(canReview(analyst)).toBe(false);
    expect(canReview(accessFor("staff", { moderation: "view" }))).toBe(false);
  });
});

describe("canMap", () => {
  it("a map 'edit' role changes the draft; only the superadmin publishes (#66)", () => {
    expect(canMap(SUPERADMIN_ACCESS, "publish")).toBe(true);
    expect(canMap(editor, "edit")).toBe(true);
    expect(canMap(editor, "publish")).toBe(false);
    expect(canMap(analyst, "view")).toBe(true);
    expect(canMap(analyst, "edit")).toBe(false);
    expect(canMap(tenant, "view")).toBe(false);
  });
});

describe("staff management and empty roles", () => {
  it("only the superadmin manages staff and roles", () => {
    expect(canManageStaff(SUPERADMIN_ACCESS)).toBe(true);
    expect(canManageStaff(editor)).toBe(false);
  });

  it("knows when a role opens nothing", () => {
    expect(hasAnySection(accessFor("staff", {}))).toBe(false);
    expect(hasAnySection(analyst)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { catalogEditable, DEFAULT_STORE_PERMS, needsStepUp, parseStorePerms, PERM_FLAGS, STEP_UP_FLAGS, visibleSections } from "./store-perms";

describe("catalogEditable", () => {
  it("needs the switch on and content not run by the mall alone", () => {
    expect(catalogEditable(DEFAULT_STORE_PERMS)).toBe(true);
    expect(catalogEditable({ ...DEFAULT_STORE_PERMS, canEditCatalog: false })).toBe(false);
    expect(catalogEditable({ ...DEFAULT_STORE_PERMS, contentMode: "mall" })).toBe(false);
    expect(catalogEditable({ ...DEFAULT_STORE_PERMS, contentMode: "store" })).toBe(true);
  });
});

describe("visibleSections (a store sees only the sections it is allowed)", () => {
  it("defaults: stock, promotions and pickup orders; no sales journal", () => {
    expect([...visibleSections(DEFAULT_STORE_PERMS)].sort()).toEqual(["orders", "promotions", "returns", "stock"]);
  });
  it("everything off hides every gated section", () => {
    const off = { ...DEFAULT_STORE_PERMS, canEditCatalog: false, canPromote: false, pickupEnabled: false, deliveryEnabled: false };
    expect(visibleSections(off).size).toBe(0);
  });
  it("sales appears only with canViewSales; orders with delivery alone", () => {
    const p = { ...DEFAULT_STORE_PERMS, canViewSales: true, pickupEnabled: false, deliveryEnabled: true };
    expect(visibleSections(p).has("sales")).toBe(true);
    expect(visibleSections(p).has("orders")).toBe(true);
  });
  it("a till-only store sees its journal, customers and till returns", () => {
    const p = { ...DEFAULT_STORE_PERMS, canViewSales: true, canEditCatalog: false, canPromote: false, pickupEnabled: false, deliveryEnabled: false };
    expect([...visibleSections(p)].sort()).toEqual(["customers", "journal", "returns", "sales"]);
  });
});

describe("parseStorePerms", () => {
  it("checkbox 'on' = true, missing = false", () => {
    const p = parseStorePerms({ contentMode: "store", flags: { canEditCatalog: "on", requiresReview: "on" } });
    expect(p).not.toBeNull();
    expect(p!.contentMode).toBe("store");
    expect(p!.canEditCatalog).toBe(true);
    expect(p!.requiresReview).toBe(true);
    expect(PERM_FLAGS.filter((f) => p![f])).toEqual(["canEditCatalog", "requiresReview"]);
  });
  it("rejects an unknown content mode and ignores unknown flags", () => {
    expect(parseStorePerms({ contentMode: "everyone", flags: {} })).toBeNull();
    expect(parseStorePerms({ contentMode: ["mall"], flags: {} })).toBeNull();
    const p = parseStorePerms({ contentMode: "mall", flags: { isAdmin: "on", canPromote: "yes" } });
    expect(p).toEqual({ ...Object.fromEntries(PERM_FLAGS.map((f) => [f, false])), contentMode: "mall" });
  });
});

describe("needsStepUp", () => {
  it("asks for 2FA only when a money or customer-data switch changes", () => {
    expect(needsStepUp(DEFAULT_STORE_PERMS, { ...DEFAULT_STORE_PERMS, canPromote: false, contentMode: "mall" })).toBe(false);
    for (const f of STEP_UP_FLAGS) expect(needsStepUp(DEFAULT_STORE_PERMS, { ...DEFAULT_STORE_PERMS, [f]: !DEFAULT_STORE_PERMS[f] })).toBe(true);
  });
});

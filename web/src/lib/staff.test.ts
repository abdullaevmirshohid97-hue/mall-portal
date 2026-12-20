import { describe, expect, it } from "vitest";
import { parseRoleInput } from "./staff";

const name = { uz: "Marketing", cy: "Маркетинг", ru: "Маркетинг" };

describe("parseRoleInput", () => {
  it("accepts a full role; a missing section means 'none'", () => {
    expect(parseRoleInput({ name, sections: { catalog: "view", map: "edit" } })).toEqual({
      ok: true,
      value: { name, sections: { catalog: "view", moderation: "none", map: "edit", promotions: "none", screens: "none", analytics: "none" } },
    });
  });

  it("needs the name in all three languages", () => {
    const res = parseRoleInput({ name: { uz: " Marketing " }, sections: {} });
    expect(res).toEqual({ ok: false, errors: { "name.cy": "required", "name.ru": "required" } });
  });

  it("refuses a bad level or an unknown section instead of saving 'none' quietly", () => {
    expect(parseRoleInput({ name, sections: { catalog: "admin" } })).toEqual({ ok: false, errors: { "sections.catalog": "invalid" } });
    expect(parseRoleInput({ name, sections: { staff: "edit" } })).toEqual({ ok: false, errors: { "sections.staff": "invalid" } });
  });

  it("refuses a name that is too long", () => {
    const res = parseRoleInput({ name: { ...name, uz: "x".repeat(41) }, sections: {} });
    expect(res).toEqual({ ok: false, errors: { "name.uz": "tooLong" } });
  });
});

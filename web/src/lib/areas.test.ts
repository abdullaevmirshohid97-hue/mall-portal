import { describe, expect, it } from "vitest";
import { isRoleAllowed, needsLogin, sessionCookieName } from "./areas";

describe("isRoleAllowed", () => {
  it("lets mall staff into admin only", () => {
    expect(isRoleAllowed("admin", "superadmin")).toBe(true);
    expect(isRoleAllowed("admin", "staff")).toBe(true);
    // The old role names are now built-in roles of kind "staff", not kinds (F48).
    expect(isRoleAllowed("admin", "content_manager")).toBe(false);
    expect(isRoleAllowed("cabinet", "staff")).toBe(false);
    expect(isRoleAllowed("cabinet", "superadmin")).toBe(false);
  });

  it("lets tenants into cabinet only", () => {
    expect(isRoleAllowed("cabinet", "tenant")).toBe(true);
    expect(isRoleAllowed("admin", "tenant")).toBe(false);
  });

  it("rejects unknown or missing roles", () => {
    expect(isRoleAllowed("admin", undefined)).toBe(false);
    expect(isRoleAllowed("admin", "customer")).toBe(false);
    expect(isRoleAllowed("admin", "")).toBe(false);
  });
});

describe("needsLogin", () => {
  it("never redirects on the public site", () => {
    expect(needsLogin("site", "/uz", false)).toBe(false);
  });

  it("redirects staff pages without a session cookie", () => {
    expect(needsLogin("admin", "/uz", false)).toBe(true);
    expect(needsLogin("cabinet", "/ru/products", false)).toBe(true);
  });

  it("lets an invited person open the invitation page without a session (E3)", () => {
    expect(needsLogin("admin", "/uz/invite/abc", false)).toBe(false);
    // Only the first path segment counts: /staff/invite is not public.
    expect(needsLogin("admin", "/uz/staff/invite", false)).toBe(true);
  });

  it("keeps the login page reachable", () => {
    expect(needsLogin("admin", "/uz/login", false)).toBe(false);
  });

  it("lets a request with a cookie through (the page checks it for real)", () => {
    expect(needsLogin("admin", "/uz", true)).toBe(false);
  });
});

describe("sessionCookieName", () => {
  it("uses a separate __Host- cookie per area", () => {
    expect(sessionCookieName("admin")).toBe("__Host-admin_session");
    expect(sessionCookieName("cabinet")).toBe("__Host-cabinet_session");
  });
});

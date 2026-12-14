import { describe, expect, it } from "vitest";
import { APP_VERSION, checkHealth } from "./health";

describe("checkHealth", () => {
  it("returns 200 with the version when the database answers", async () => {
    const res = await checkHealth(async () => {});
    expect(res.code).toBe(200);
    expect(res.body).toEqual({ status: "ok", version: APP_VERSION, db: "ok" });
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("returns 503 without error details when the database is down", async () => {
    const res = await checkHealth(async () => {
      throw new Error("connect ECONNREFUSED 10.0.0.5:5432 password=...");
    });
    expect(res.code).toBe(503);
    expect(JSON.stringify(res.body)).not.toContain("ECONNREFUSED");
  });
});

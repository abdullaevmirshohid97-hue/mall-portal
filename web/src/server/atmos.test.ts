// ATMOS client (Stage 8 D), with fetch stubbed: what protects us from marking money we never checked.
import { afterEach, describe, expect, it, vi } from "vitest";
import { atmosInvoiceState } from "./atmos";

const keys = { consumerKey: "k", consumerSecret: "s", storeId: "1" };
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

function stub(state: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => (String(url).endsWith("/token") ? json({ access_token: "t", expires_in: 3600 }) : json(state))),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("atmosInvoiceState", () => {
  it("is paid only when ATMOS says final, success and the same amount", async () => {
    stub({ final: true, success: true, amount: 100000 });
    expect(await atmosInvoiceState("c1", keys, "p1", 100000)).toBe("paid");
  });

  it("refuses a paid answer without an amount or with another amount", async () => {
    stub({ final: true, success: true });
    await expect(atmosInvoiceState("c2", keys, "p1", 100000)).rejects.toThrow(/amount/);
    stub({ final: true, success: true, amount: 99000 });
    await expect(atmosInvoiceState("c3", keys, "p1", 100000)).rejects.toThrow(/amount/);
  });

  it("reads a final failure and an open invoice", async () => {
    stub({ final: true, success: false });
    expect(await atmosInvoiceState("c4", keys, "p1", 100000)).toBe("failed");
    stub({ final: false });
    expect(await atmosInvoiceState("c5", keys, "p1", 100000)).toBe("open");
  });
});

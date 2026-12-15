import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_VERSION } from "./health";
import { readAppVersion } from "./version";

const ROOT_VERSION = join(process.cwd(), "..", "VERSION");

function tempFile(content: string): string {
  const file = join(mkdtempSync(join(tmpdir(), "version-")), "VERSION");
  writeFileSync(file, content);
  return file;
}

describe("readAppVersion", () => {
  it("reads the repo-root VERSION file", () => {
    expect(readAppVersion()).toBe(readFileSync(ROOT_VERSION, "utf8").trim());
  });

  it("trims the trailing newline and CRLF", () => {
    expect(readAppVersion(tempFile("1.2.3\r\n"))).toBe("1.2.3");
  });

  it("fails loudly on a version that is not X.Y.Z", () => {
    expect(() => readAppVersion(tempFile("v1.2"))).toThrow(/X\.Y\.Z/);
  });

  it("fails loudly when the file is missing", () => {
    expect(() => readAppVersion(join(tmpdir(), "no-such-dir", "VERSION"))).toThrow();
  });
});

describe("APP_VERSION", () => {
  // Protects against the 0.2.0 bug: /health showed web/package.json's 0.1.0.
  it("equals the repo-root VERSION file", () => {
    expect(APP_VERSION).toBe(readFileSync(ROOT_VERSION, "utf8").trim());
  });
});

// CSV for Excel (Stage 14). Protects against "CSV injection": a customer name
// or product title that starts with = + - @ must open as text, not a formula.
import { describe, expect, it } from "vitest";
import { csvCell, fileSlug, toCsv } from "./csv";

describe("csvCell", () => {
  it("turns formula-like text into text", () => {
    expect(csvCell("=HYPERLINK(\"http://x\",\"ok\")")).toBe(`"'=HYPERLINK(""http://x"",""ok"")"`);
    expect(csvCell("+998901234567")).toBe("'+998901234567");
    expect(csvCell("-2+3")).toBe("'-2+3");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("\tcmd")).toBe("'\tcmd");
  });
  it("keeps numbers as numbers, even negative ones", () => {
    expect(csvCell(-5000)).toBe("-5000");
    expect(csvCell(0)).toBe("0");
    expect(csvCell(Number.NaN)).toBe("");
  });
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("Ko'ylak, oq")).toBe(`"Ko'ylak, oq"`);
    expect(csvCell('19" ekran')).toBe(`"19"" ekran"`);
    expect(csvCell("a\nb")).toBe(`"a\nb"`);
    expect(csvCell(null)).toBe("");
  });
});

describe("toCsv", () => {
  it("starts with a BOM and uses CRLF", () => {
    expect(toCsv([["Ism", "Jami"], ["Ўткир", 1000]])).toBe("﻿Ism,Jami\r\nЎткир,1000\r\n");
  });
  it("file names keep only safe characters", () => {
    expect(fileSlug('Zara "Kids"/../x')).toBe("Zara-Kids-x");
    expect(fileSlug("Ўзбек")).toBe("store");
  });
});

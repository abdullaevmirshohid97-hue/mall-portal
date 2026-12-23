import { inflateRawSync } from "node:zlib";
import { expect, it } from "vitest";
import { columnName, toXlsx } from "./xlsx";

/** Reads the ZIP back through its central directory, as Excel does. */
function unzip(b: Buffer): Record<string, string> {
  const end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  const out: Record<string, string> = {};
  let p = b.readUInt32LE(end + 16);
  for (let i = 0; i < b.readUInt16LE(end + 10); i++) {
    expect(b.readUInt32LE(p)).toBe(0x02014b50);
    const size = b.readUInt32LE(p + 20);
    const nameLength = b.readUInt16LE(p + 28);
    const local = b.readUInt32LE(p + 42);
    const name = b.toString("utf8", p + 46, p + 46 + nameLength);
    expect(b.readUInt32LE(local)).toBe(0x04034b50);
    const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    out[name] = inflateRawSync(b.subarray(start, start + size)).toString("utf8");
    p += 46 + nameLength;
  }
  return out;
}

it("names columns like Excel", () => {
  expect([0, 25, 26, 51, 52, 701, 702].map(columnName)).toEqual(["A", "Z", "AA", "AZ", "BA", "ZZ", "AAA"]);
});

it("writes numbers as numbers and text as text, never a formula", () => {
  const files = unzip(toXlsx("Oylik 2026/12", [["Xodim", "Jami"], ["=HYPERLINK(\"x\")", 1500000], ["Ўғил & <qiz>\u0001", 2.5], [null, -3]]));
  const sheet = files["xl/worksheets/sheet1.xml"];
  expect(sheet).not.toContain("<f>");
  expect(sheet).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">=HYPERLINK(&quot;x&quot;)</t></is></c>');
  expect(sheet).toContain('<c r="B2" s="2"><v>1500000</v></c>');
  expect(sheet).toContain('<c r="B3" s="3"><v>2.5</v></c>');
  expect(sheet).toContain("Ўғил &amp; &lt;qiz&gt;</t>"); // the control character is gone
  expect(sheet).toContain('<row r="4"><c r="B4" s="2"><v>-3</v></c></row>');
  expect(files["xl/workbook.xml"]).toContain('name="Oylik 2026 12"');
  expect(Object.keys(files)).toHaveLength(6);
});

import { describe, expect, it } from "vitest";
import { imageUrl, logoUrl, parseMediaPath, pickWidth, qualityOf, srcSet, variantWidthsFor } from "./images";

const ID = "05aea68f-329b-4a8a-977d-b692523648ea";

describe("qualityOf", () => {
  // Protects the badge the shop owner sees: it must use the LONG side, portrait or landscape.
  it("labels by the long side", () => {
    expect(qualityOf(3840, 4800)).toBe("4k");
    expect(qualityOf(4800, 3840)).toBe("4k");
    expect(qualityOf(2048, 2560)).toBe("2k");
    expect(qualityOf(1280, 1600)).toBe("ok");
    expect(qualityOf(900, 1125)).toBe("low");
  });
});

describe("variantWidthsFor", () => {
  it("never upscales and keeps the original width as the largest copy", () => {
    expect(variantWidthsFor(5000)).toEqual([480, 960, 1600, 2560, 3840]);
    expect(variantWidthsFor(3840)).toEqual([480, 960, 1600, 2560, 3840]);
    expect(variantWidthsFor(2000)).toEqual([480, 960, 1600, 2000]);
    expect(variantWidthsFor(700)).toEqual([480, 700]);
  });
});

describe("urls", () => {
  it("builds srcset and picks the smallest sharp-enough copy", () => {
    expect(imageUrl(ID, 960)).toBe(`/media/p/${ID}/960.webp`);
    expect(srcSet(ID, [480, 960])).toBe(`/media/p/${ID}/480.webp 480w, /media/p/${ID}/960.webp 960w`);
    expect(pickWidth([480, 960, 1600], 900)).toBe(960);
    expect(pickWidth([480, 960], 3000)).toBe(960);
  });
});

describe("parseMediaPath", () => {
  // The media route reads files from disk: anything but "p/<uuid>/<n>.webp" must be refused.
  it("accepts only p/<uuid>/<width>.webp", () => {
    expect(parseMediaPath(["p", ID, "960.webp"])).toEqual({ kind: "p", imageId: ID, width: 960 });
    expect(parseMediaPath(["p", "..", "960.webp"])).toBeNull();
    expect(parseMediaPath(["p", ID, "960.jpg"])).toBeNull();
    expect(parseMediaPath(["p", ID, "..%2F960.webp"])).toBeNull();
    expect(parseMediaPath(["o", ID, "960.webp"])).toBeNull();
    expect(parseMediaPath(["p", ID, "99999.webp"])).toBeNull();
    expect(parseMediaPath(["p", ID, "960.webp", "x"])).toBeNull();
  });

  it("accepts store logos only at the three logo widths", () => {
    expect(parseMediaPath(["l", ID, "256.webp"])).toEqual({ kind: "l", imageId: ID, width: 256 });
    expect(parseMediaPath(["l", ID, "960.webp"])).toBeNull();
    expect(parseMediaPath(["l", "..", "256.webp"])).toBeNull();
    expect(logoUrl(ID, 256)).toBe(`/media/l/${ID}/256.webp`);
  });
});

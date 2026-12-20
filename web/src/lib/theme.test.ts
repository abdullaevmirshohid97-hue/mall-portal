import { describe, expect, it } from "vitest";
import { THEME_STORAGE_KEY, pickTheme, themeBootScript } from "./theme";

describe("pickTheme", () => {
  it("is day in the daytime on a light device", () => {
    expect(pickTheme(null, false, 6)).toBe("day");
    expect(pickTheme(null, false, 12)).toBe("day");
    expect(pickTheme(null, false, 17)).toBe("day");
  });

  it("is night in the evening and at night", () => {
    expect(pickTheme(null, false, 18)).toBe("night");
    expect(pickTheme(null, false, 23)).toBe("night");
    expect(pickTheme(null, false, 0)).toBe("night");
    expect(pickTheme(null, false, 5)).toBe("night");
  });

  it("follows the device dark mode", () => {
    expect(pickTheme(null, true, 12)).toBe("night");
  });

  it("lets a manual choice win over time and device", () => {
    expect(pickTheme("day", true, 22)).toBe("day");
    expect(pickTheme("night", false, 12)).toBe("night");
  });

  it("ignores unknown stored values", () => {
    expect(pickTheme("purple", false, 12)).toBe("day");
  });
});

describe("themeBootScript", () => {
  // Runs the real inline script against a fake browser.
  function run(stored: string | null, dark: boolean, hour: number, storageThrows = false) {
    const html = { dataset: {} as Record<string, string> };
    const RealDate = Date;
    const FakeDate = class extends RealDate {
      getHours() {
        return hour;
      }
    };
    const localStorage = {
      getItem: (key: string) => {
        if (storageThrows) throw new Error("blocked");
        return key === THEME_STORAGE_KEY ? stored : null;
      },
    };
    const matchMedia = () => ({ matches: dark });
    new Function("document", "localStorage", "matchMedia", "Date", themeBootScript())(
      { documentElement: html },
      localStorage,
      matchMedia,
      FakeDate,
    );
    return html.dataset.theme;
  }

  it("sets the same theme as pickTheme", () => {
    expect(run(null, false, 12)).toBe("day");
    expect(run(null, false, 20)).toBe("night");
    expect(run(null, true, 12)).toBe("night");
    expect(run("day", true, 20)).toBe("day");
  });

  it("falls back to day when storage is blocked", () => {
    expect(run(null, false, 20, true)).toBe("day");
  });
});

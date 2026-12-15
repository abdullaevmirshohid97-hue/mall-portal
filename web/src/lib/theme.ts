// Day / night theme rules. Pure, so they are unit-tested and can also be
// inlined into the boot script that runs before the first paint.

export type Theme = "day" | "night";

export const THEME_STORAGE_KEY = "poytaxt-theme";

/**
 * A manual choice ("day" / "night") wins; otherwise night when the device asks
 * for dark mode or the local hour is 18:00–05:59.
 *
 * Keep this function self-contained (no outer variables, no imports):
 * its source text is copied into the inline boot script.
 */
export function pickTheme(stored: string | null, prefersDark: boolean, hour: number): Theme {
  if (stored === "day" || stored === "night") return stored;
  if (prefersDark) return "night";
  return hour >= 18 || hour < 6 ? "night" : "day";
}

/** Inline script for <head>: sets <html data-theme> before the page is painted. */
export function themeBootScript(): string {
  return `(function(){var d=document.documentElement;try{d.dataset.theme=(${pickTheme.toString()})(localStorage.getItem(${JSON.stringify(
    THEME_STORAGE_KEY,
  )}),matchMedia("(prefers-color-scheme: dark)").matches,new Date().getHours())}catch(e){d.dataset.theme="day"}})()`;
}

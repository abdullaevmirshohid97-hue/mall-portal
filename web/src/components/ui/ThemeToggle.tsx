"use client";

import { useSyncExternalStore } from "react";
import { THEME_STORAGE_KEY, type Theme } from "@/lib/theme";

// The theme lives on <html data-theme> (set by the boot script), so the
// button reads it from the DOM instead of keeping its own copy in state.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}
const getTheme = () => (document.documentElement.dataset.theme === "night" ? "night" : "day");
const getServerTheme = () => null;

export function ThemeToggle({
  labels,
  className = "glass grid size-10 place-items-center rounded-full text-ink",
}: {
  labels: Record<Theme, string>;
  className?: string;
}) {
  const theme = useSyncExternalStore(subscribe, getTheme, getServerTheme);
  const next: Theme = theme === "night" ? "day" : "night";

  function toggle() {
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Storage blocked (private mode): the choice lasts until reload.
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className={className}
      aria-label={labels[next]}
      title={labels[next]}
    >
      {/* Before hydration the theme is unknown: render an empty, same-size button. */}
      <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        {theme === "night" ? (
          <>
            <circle cx="12" cy="12" r="4.2" />
            <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" strokeLinecap="round" />
          </>
        ) : theme === "day" ? (
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" strokeLinejoin="round" />
        ) : null}
      </svg>
    </button>
  );
}

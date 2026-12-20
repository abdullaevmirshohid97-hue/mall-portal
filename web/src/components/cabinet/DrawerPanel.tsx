"use client";
// Right-hand panel over the page (full screen on phones). Esc or the backdrop
// closes it by going back to the list URL; focus moves into the panel on open.

import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export function DrawerPanel({ closeHref, title, closeLabel, children }: { closeHref: string; title: string; closeLabel: string; children: ReactNode }) {
  const router = useRouter();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") router.push(closeHref, { scroll: false });
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [closeHref, router]);

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <Link href={closeHref} scroll={false} aria-label={closeLabel} tabIndex={-1} className="absolute inset-0 bg-chrome/45" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        tabIndex={-1}
        // Focus lands here only so screen readers start inside; no visible ring for that.
        style={{ outline: "none" }}
        className="relative flex h-full w-full max-w-[720px] flex-col bg-canvas shadow-2xl"
      >
        <header className="flex items-center gap-3 border-b border-line bg-surface px-5 py-3.5">
          <h2 id="drawer-title" className="line-clamp-1 text-lg font-bold">
            {title}
          </h2>
          <Link href={closeHref} scroll={false} className="btn btn-sm ml-auto" aria-label={closeLabel}>
            ✕ <span className="max-sm:sr-only">{closeLabel}</span>
          </Link>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
      </div>
    </div>
  );
}

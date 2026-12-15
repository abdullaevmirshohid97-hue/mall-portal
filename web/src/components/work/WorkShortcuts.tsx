"use client";
// One-key shortcuts shown in the sidebar (T = products, ...). Ignored while the
// user types in a field or holds Ctrl/Alt/Cmd, so they never steal real input.

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function WorkShortcuts({ keys }: { keys: Record<string, string> }) {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable=''], [contenteditable=true], [role=dialog]")) return;
      const href = keys[e.key.toUpperCase()];
      if (href) {
        e.preventDefault();
        router.push(href);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [keys, router]);
  return null;
}

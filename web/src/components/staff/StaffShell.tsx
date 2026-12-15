import type { ReactNode } from "react";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import type { Locale } from "@/lib/routing";

/** Common frame for admin and cabinet pages. */
export function StaffShell({
  locale,
  label,
  actions,
  nav,
  children,
}: {
  locale: Locale;
  label: string;
  actions?: ReactNode;
  /** Section links under the header (admin). */
  nav?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="flex-1 bg-canvas">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10 bg-surface px-6 py-4">
        <div className="flex items-baseline gap-3">
          <span className="font-extrabold text-xl tracking-[0.3em]">POYTAXT<span className="text-coral">.</span></span>
          <span className="text-xs uppercase tracking-widest text-ink/50">{label}</span>
        </div>
        <div className="flex items-center gap-5">
          <LocaleSwitcher current={locale} />
          {actions}
        </div>
      </header>
      {nav}
      {children}
    </main>
  );
}

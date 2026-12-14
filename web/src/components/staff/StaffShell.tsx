import type { ReactNode } from "react";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import type { Locale } from "@/lib/routing";

/** Common frame for admin and cabinet pages. */
export function StaffShell({
  locale,
  label,
  actions,
  children,
}: {
  locale: Locale;
  label: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="flex-1 bg-sand">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10 bg-paper px-6 py-4">
        <div className="flex items-baseline gap-3">
          <span className="font-serif text-xl tracking-[0.2em] text-gold-text">POYTAXT</span>
          <span className="text-xs uppercase tracking-widest text-ink/50">{label}</span>
        </div>
        <div className="flex items-center gap-5">
          <LocaleSwitcher current={locale} />
          {actions}
        </div>
      </header>
      {children}
    </main>
  );
}

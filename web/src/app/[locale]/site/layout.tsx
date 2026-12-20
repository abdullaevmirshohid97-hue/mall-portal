import { Suspense, type ReactNode } from "react";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteTracker } from "@/components/site/Tracker";

// Every public site page sends analytics events (Stage 7 A; F12) and ends with
// the footer: the mall's channels and its JSON-LD (Stage 7 C; F28). Screens and
// kiosks have their own counters (screen_stats), staff pages none.
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <Suspense fallback={null}>
        <SiteFooter />
      </Suspense>
      <Suspense fallback={null}>
        <SiteTracker />
      </Suspense>
    </>
  );
}

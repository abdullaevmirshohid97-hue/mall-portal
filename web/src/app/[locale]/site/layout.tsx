import { Suspense, type ReactNode } from "react";
import { SiteTracker } from "@/components/site/Tracker";

// Every public site page sends analytics events (Stage 7 A; F12). Screens and
// kiosks have their own counters (screen_stats), staff pages none.
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <Suspense fallback={null}>
        <SiteTracker />
      </Suspense>
    </>
  );
}

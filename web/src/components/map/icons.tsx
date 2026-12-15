// Map glyphs drawn in a 24×24 box (no emoji: they look different on every OS).
// Used for markers (WC, info, ...) and for lift/stairs/escalator zones.
import type { ReactNode } from "react";
import type { MarkerKind, ZoneType } from "@/lib/map/doc";

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export const GLYPHS: Record<string, ReactNode> = {
  wc: (
    <g {...stroke}>
      <circle cx="7" cy="4.5" r="1.8" />
      <path d="M7 7.5v6M4.5 9.5h5M5.5 20l1.5-6.5L8.5 20" />
      <circle cx="17" cy="4.5" r="1.8" />
      <path d="M17 7.5l-3 7h6zM15.8 14.5V20M18.2 14.5V20" />
      <path d="M12 2v20" strokeWidth={1} opacity={0.5} />
    </g>
  ),
  info: (
    <g {...stroke}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6" strokeWidth={2.4} />
      <circle cx="12" cy="7.5" r="0.6" fill="currentColor" />
    </g>
  ),
  prayer: (
    <g {...stroke}>
      <path d="M15.5 4.5a7.5 7.5 0 1 0 4 12.5 6 6 0 1 1-4-12.5z" />
      <path d="M17.5 8.5l.6 1.4 1.5.1-1.1 1 .3 1.5-1.3-.8-1.3.8.3-1.5-1.1-1 1.5-.1z" fill="currentColor" strokeWidth={0.6} />
    </g>
  ),
  atm: (
    <g {...stroke}>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M3 10h18M6.5 14.5h4" />
    </g>
  ),
  kids: (
    <g {...stroke}>
      <ellipse cx="12" cy="8.5" rx="5" ry="6" />
      <path d="M12 14.5l-1 1.5h2zM12 16c0 2 1.5 3 0 6" />
    </g>
  ),
  cafe: (
    <g {...stroke}>
      <path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" />
      <path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M7 3.5c0 1.5 1 1.5 1 3M11 3.5c0 1.5 1 1.5 1 3" />
    </g>
  ),
  firstaid: (
    <g {...stroke}>
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <path d="M12 7.5v9M7.5 12h9" strokeWidth={2.6} />
    </g>
  ),
  parking: (
    <g {...stroke}>
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <path d="M9.5 17V7h3.5a3 3 0 0 1 0 6H9.5" strokeWidth={2.2} />
    </g>
  ),
  lift: (
    <g {...stroke}>
      <rect x="4" y="2.5" width="16" height="19" rx="2.5" />
      <path d="M12 2.5v19" />
      <path d="M6.5 9l2-2.5 2 2.5M13.5 15l2 2.5 2-2.5" />
    </g>
  ),
  stairs: (
    <g {...stroke}>
      <path d="M3 20h4.5v-4.5H12V11h4.5V6.5H21" />
    </g>
  ),
  escalator: (
    <g {...stroke}>
      <path d="M3 19h4.5L16 8.5h5" strokeWidth={2.2} />
      <circle cx="9.5" cy="6" r="1.6" />
      <path d="M9.5 8.5v4" />
    </g>
  ),
  entrance: (
    <g {...stroke}>
      <path d="M13 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" />
      <path d="M3 12h11M10 8l4 4-4 4" />
    </g>
  ),
  qr: (
    <g fill="currentColor">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="3" height="3" />
      <rect x="18" y="18" width="3" height="3" />
      <rect x="5.2" y="5.2" width="2.6" height="2.6" fill="#fff" />
      <rect x="16.2" y="5.2" width="2.6" height="2.6" fill="#fff" />
      <rect x="5.2" y="16.2" width="2.6" height="2.6" fill="#fff" />
    </g>
  ),
  service: (
    <g {...stroke}>
      <path d="M4 17h16M6 17a6 6 0 0 1 12 0M12 9V7.5M10.5 7.5h3" />
    </g>
  ),
  store: (
    <g {...stroke}>
      <path d="M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16" />
      <path d="M9.5 20v-5h5v5" />
    </g>
  ),
  empty: <g {...stroke}><path d="M12 7v10M7 12h10" /></g>,
  plant: <g />,
  fountain: <g fill="none" stroke="currentColor" strokeWidth={1.6}><circle cx={12} cy={12} r={9} /><circle cx={12} cy={12} r={5} /><circle cx={12} cy={12} r={1.6} fill="currentColor" /></g>,
  logo: <g {...stroke}><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M7 15l3-4 3 3 2-2 2 3" /></g>,
  text: <g {...stroke}><path d="M5 6h14M12 6v13" strokeWidth={2.2} /></g>,
  pin: (
    <g>
      <path d="M12 22s7-6.6 7-12a7 7 0 1 0-14 0c0 5.4 7 12 7 12z" fill="currentColor" />
      <circle cx="12" cy="10" r="2.8" fill="#fff" />
    </g>
  ),
};

/** A glyph centered at (x, y) with the given size, for use inside an <svg>. */
export function Glyph({ name, x, y, size, color }: { name: MarkerKind | ZoneType | "pin"; x: number; y: number; size: number; color?: string }) {
  const s = size / 24;
  return (
    <g transform={`translate(${x - size / 2} ${y - size / 2}) scale(${s})`} style={{ color }}>
      {GLYPHS[name]}
    </g>
  );
}

/** Same glyph as an inline icon for buttons and lists. */
export function GlyphIcon({ name, className }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className ?? "size-4"}>
      {GLYPHS[name] ?? GLYPHS.store}
    </svg>
  );
}

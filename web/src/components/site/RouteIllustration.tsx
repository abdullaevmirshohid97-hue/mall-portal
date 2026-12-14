// Decorative floor plan with an animated route: it shows the kiosk -> store
// idea on the home page. The real map and routing come in Stage 3.
const ROOMS = [
  { x: 40, y: 40, w: 140, h: 120, n: "201" },
  { x: 196, y: 40, w: 120, h: 120, n: "202" },
  { x: 332, y: 40, w: 150, h: 120, n: "203" },
  { x: 40, y: 360, w: 160, h: 120, n: "208" },
  { x: 216, y: 360, w: 130, h: 120, n: "209" },
  { x: 362, y: 360, w: 140, h: 120, n: "210" },
  { x: 518, y: 330, w: 140, h: 150, n: "211" },
];

export function RouteIllustration({ escalator, eta }: { escalator: string; eta: string }) {
  return (
    <figure>
      <svg viewBox="0 0 700 520" className="block h-auto w-full" aria-hidden="true">
        <defs>
          <linearGradient id="route-grad" x1="0" x2="1">
            <stop offset="0" stopColor="var(--sky)" />
            <stop offset=".6" stopColor="var(--violet)" />
            <stop offset="1" stopColor="var(--coral)" />
          </linearGradient>
        </defs>
        {ROOMS.map((r) => (
          <g key={r.n}>
            <rect className="map-room" x={r.x} y={r.y} width={r.w} height={r.h} rx="14" />
            <text className="map-label" x={r.x + r.w / 2} y={r.y + r.h / 2 + 8} textAnchor="middle">
              {r.n}
            </text>
          </g>
        ))}
        <rect className="map-room-dest" x="498" y="40" width="160" height="150" rx="14" />
        <text className="map-label" x="578" y="124" textAnchor="middle" style={{ fill: "var(--coral-ink)", fontWeight: 800 }}>
          214
        </text>
        <rect x="290" y="218" width="120" height="70" rx="12" fill="color-mix(in srgb, var(--violet) 8%, transparent)" stroke="var(--violet)" strokeOpacity=".45" strokeDasharray="4 4" />
        <text className="map-label" x="350" y="261" textAnchor="middle" style={{ fontSize: 17 }}>
          ⇅ {escalator}
        </text>
        <path className="map-route" stroke="url(#route-grad)" d="M120 300 L290 272 L410 272 L578 272 L578 196" />
        <circle className="map-pulse" cx="120" cy="300" r="9" />
        <circle cx="120" cy="300" r="9" fill="var(--sky)" stroke="var(--surface)" strokeWidth="3" />
        <circle cx="578" cy="196" r="12" fill="var(--coral)" stroke="var(--surface)" strokeWidth="4" />
      </svg>
      <figcaption className="px-4 pb-3 text-sm font-semibold text-ink-2">{eta}</figcaption>
    </figure>
  );
}

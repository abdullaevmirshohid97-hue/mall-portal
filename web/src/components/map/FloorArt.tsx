// Draws one floor of the map document as SVG (Stage 3, F4/F18): the warm
// "marble and gold" look of the customer's reference, from data only.
// Shared by the editor canvas and the public map; no hooks, no event handlers —
// callers wrap it and handle pointers themselves.
import type { ReactNode } from "react";
import { pickText, type TextLocale } from "@/lib/catalog";
import type { Floor, Marker, Zone } from "@/lib/map/doc";
import { bbox, centroid, type Point } from "@/lib/map/geometry";
import { Glyph } from "./icons";

export type StoreInfo = { id: string; name: unknown; unit: string | null; logoUrl: string | null };

export type FloorArtProps = {
  floor: Floor;
  stores: ReadonlyMap<string, StoreInfo>;
  locale: TextLocale;
  /** Unique per <svg> on the page: gradient and clip ids are prefixed with it. */
  uid: string;
  /** Zones drawn in gold (search result, category, route target). */
  highlight?: ReadonlySet<string>;
  /** Dim everything that is not highlighted. */
  dim?: boolean;
  /** The selected zone gets the strongest gold. */
  selectedId?: string | null;
  /** Editor: dotted corridors, nodes, dashed empty zones. */
  editor?: boolean;
  /** Route on this floor (floor coordinates). */
  route?: Point[];
  /** "You are here". */
  you?: Point | null;
  /** Extra SVG on top (editor handles, labels). */
  children?: ReactNode;
};

const poly = (pts: readonly Point[]) => pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

/** Font size that fits `text` into a box (rough width: 0.58 em per letter). */
function fit(text: string, w: number, h: number, max: number) {
  const byWidth = (w * 0.86) / Math.max(3, text.length * 0.58);
  return Math.max(6, Math.min(max, byWidth, h * 0.28));
}

function ZoneShape({ z, floor, info, locale, uid, hl, sel, dim, editor }: {
  z: Zone; floor: Floor; info?: StoreInfo; locale: TextLocale; uid: string; hl: boolean; sel: boolean; dim: boolean; editor: boolean;
}) {
  const b = bbox(z.points);
  const [cx, cy] = centroid(z.points);
  const u = floor.unitsPerMeter;
  const pts = poly(z.points);
  const faded = dim && !hl && !sel ? 0.35 : 1;
  const gold = hl || sel;
  const clip = `${uid}-c-${z.id}`;
  const label = z.label ? pickText(z.label, locale) : "";

  if (z.type === "store" || z.type === "empty") {
    const name = info ? pickText(info.name, locale) : label;
    const unit = info?.unit ?? "";
    const empty = z.type === "empty" || (!info && !label);
    const fs = fit(name || "—", b.w, b.h, 2.6 * u);
    const logo = info?.logoUrl;
    const logoSize = Math.min(b.w * 0.42, b.h * 0.32, 4.2 * u);
    // Without a logo, a gold-ringed monogram keeps every card branded.
    const mono = !logo && !empty && name && b.h > 8 * u ? Array.from(name.trim())[0]?.toUpperCase() : "";
    const monoR = logoSize * 0.42;
    const textY = logo ? cy + logoSize * 0.55 : mono ? cy + monoR * 1.1 : cy;
    return (
      <g opacity={faded}>
        <polygon
          points={pts}
          fill={gold ? `url(#${uid}-gold)` : empty ? "rgba(255,255,255,.55)" : `url(#${uid}-card)`}
          stroke={gold ? "#8a5a00" : empty && editor ? "#d64545" : "#d8ccb4"}
          strokeWidth={gold ? 0.35 * u : 0.18 * u}
          strokeDasharray={empty ? `${0.8 * u} ${0.5 * u}` : undefined}
          strokeLinejoin="round"
          filter={empty ? undefined : `url(#${uid}-shadow)`}
        />
        {!empty && <polygon points={pts} fill="none" stroke="rgba(255,255,255,.9)" strokeWidth={0.08 * u} transform={`translate(0 ${0.1 * u})`} />}
        {logo && (
          <g>
            <clipPath id={`${clip}-logo`}>
              <rect x={cx - logoSize / 2} y={textY - fs * 1.1 - logoSize} width={logoSize} height={logoSize} rx={logoSize * 0.22} />
            </clipPath>
            <image href={logo} x={cx - logoSize / 2} y={textY - fs * 1.1 - logoSize} width={logoSize} height={logoSize} clipPath={`url(#${clip}-logo)`} preserveAspectRatio="xMidYMid slice" />
          </g>
        )}
        {!empty && (
          <g clipPath={`url(#${clip}-card)`}>
            <clipPath id={`${clip}-card`}>
              <polygon points={pts} />
            </clipPath>
            <rect x={b.x} y={b.y} width={b.w} height={0.45 * u} fill={gold ? "#fff3d6" : `url(#${uid}-gold)`} opacity={0.9} />
          </g>
        )}
        {mono && (
          <g>
            <circle cx={cx} cy={textY - fs * 1.05 - monoR} r={monoR} fill={gold ? "rgba(255,255,255,.18)" : "#fbf6ea"} stroke={gold ? "#fff3d6" : `url(#${uid}-gold)`} strokeWidth={0.22 * u} />
            <text x={cx} y={textY - fs * 1.05 - monoR} dy="0.35em" textAnchor="middle" fontSize={monoR * 1.05} fontWeight={700} fill={gold ? "#fff" : "#9a6a12"} style={{ fontFamily: "var(--font-display, Georgia, serif)" }}>
              {mono}
            </text>
          </g>
        )}
        {name ? (
          <text x={cx} y={textY} textAnchor="middle" fontSize={fs} fontWeight={700} fill={gold ? "#fff" : "#1b2433"} style={{ fontFamily: "var(--font-display, Georgia, serif)" }}>
            {name}
          </text>
        ) : empty && editor ? (
          <text x={cx} y={cy} textAnchor="middle" fontSize={Math.min(1.4 * u, b.w / 8)} fill="#d64545" fontWeight={600}>＋</text>
        ) : null}
        {unit && (
          <text x={cx} y={textY + fs * 1.15} textAnchor="middle" fontSize={Math.max(5, fs * 0.55)} fill={gold ? "#fff3d6" : "#8a8170"} letterSpacing={0.05 * u}>
            {unit}
          </text>
        )}
      </g>
    );
  }

  // Service and connector zones: a tinted plate with a glyph.
  const tone: Record<string, { fill: string; stroke: string; ink: string }> = {
    lift: { fill: "#e6eefc", stroke: "#93acd8", ink: "#2f5aa8" },
    escalator: { fill: "#3a3f48", stroke: "#23272e", ink: "#e9edf3" },
    stairs: { fill: "#f1e9da", stroke: "#cdbb98", ink: "#7a6236" },
    service: { fill: "#eef0f4", stroke: "#c9ced8", ink: "#4a5568" },
    entrance: { fill: "#dff3ea", stroke: "#1f9d6a", ink: "#137a50" },
    qr: { fill: "#1b2433", stroke: "#1b2433", ink: "#ffffff" },
    parking: { fill: "#eceef2", stroke: "#b9c0cc", ink: "#4a5568" },
  };
  const c = tone[z.type] ?? tone.service;
  const glyph = Math.min(b.w, b.h) * 0.55;
  const steps: ReactNode[] = [];
  if (z.type === "escalator" || z.type === "stairs") {
    // Treads across the long side.
    const along = b.h >= b.w;
    const n = Math.max(4, Math.round((along ? b.h : b.w) / (0.45 * u)));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      steps.push(
        along ? (
          <line key={i} x1={b.x} x2={b.x + b.w} y1={b.y + t * b.h} y2={b.y + t * b.h} stroke={z.type === "escalator" ? "#8d939d" : "#cdbb98"} strokeWidth={0.07 * u} />
        ) : (
          <line key={i} y1={b.y} y2={b.y + b.h} x1={b.x + t * b.w} x2={b.x + t * b.w} stroke={z.type === "escalator" ? "#8d939d" : "#cdbb98"} strokeWidth={0.07 * u} />
        ),
      );
    }
  }
  return (
    <g opacity={faded}>
      <clipPath id={clip}>
        <polygon points={pts} />
      </clipPath>
      <polygon points={pts} fill={gold ? `url(#${uid}-gold)` : c.fill} stroke={gold ? "#8a5a00" : c.stroke} strokeWidth={0.18 * u} strokeLinejoin="round" filter={`url(#${uid}-shadow)`} />
      {steps.length > 0 && <g clipPath={`url(#${clip})`}>{steps}</g>}
      {z.type !== "escalator" && z.type !== "stairs" && <Glyph name={z.type} x={cx} y={label ? cy - glyph * 0.15 : cy} size={glyph} color={gold ? "#fff" : c.ink} />}
      {label && (
        <text x={cx} y={b.y + b.h + 1.3 * u} textAnchor="middle" fontSize={Math.max(6, 1.05 * u)} fontWeight={700} fill="#4a4436">
          {label}
        </text>
      )}
    </g>
  );
}

function MarkerShape({ m, floor, info, locale, uid }: { m: Marker; floor: Floor; info?: StoreInfo; locale: TextLocale; uid: string }) {
  const u = floor.unitsPerMeter;
  const r = m.size / 2;
  const rot = m.rotation ? `rotate(${m.rotation} ${m.x} ${m.y})` : undefined;
  if (m.kind === "fountain") {
    // Atrium fountain: a stone basin, water rings and a gold rim.
    return (
      <g transform={rot}>
        <circle cx={m.x} cy={m.y} r={r} fill="#efe6d2" stroke={`url(#${uid}-gold)`} strokeWidth={r * 0.06} />
        <circle cx={m.x} cy={m.y} r={r * 0.84} fill="#cfe6f0" />
        <circle cx={m.x} cy={m.y} r={r * 0.84} fill="none" stroke="#9cc7da" strokeWidth={r * 0.03} />
        <circle cx={m.x} cy={m.y} r={r * 0.6} fill="none" stroke="#ffffff" strokeWidth={r * 0.035} opacity={0.8} />
        <circle cx={m.x} cy={m.y} r={r * 0.38} fill="none" stroke="#9cc7da" strokeWidth={r * 0.03} />
        <circle cx={m.x} cy={m.y} r={r * 0.2} fill="#efe6d2" stroke="#c9b48a" strokeWidth={r * 0.04} />
        {m.text && (
          <text x={m.x} y={m.y + r + Math.max(6, 1.1 * floor.unitsPerMeter)} textAnchor="middle" fontSize={Math.max(6, 1.05 * floor.unitsPerMeter)} fontWeight={700} fill="#8a6a2a" letterSpacing={0.1 * floor.unitsPerMeter}>
            {m.text.toUpperCase()}
          </text>
        )}
      </g>
    );
  }
  if (m.kind === "plant") {
    // A potted plant from above: leaves in a ring of soft greens.
    const leaves = 7;
    return (
      <g transform={rot}>
        <circle cx={m.x} cy={m.y} r={r * 0.95} fill="#3f6b33" opacity={0.25} />
        {Array.from({ length: leaves }, (_, i) => {
          const a = (i / leaves) * Math.PI * 2;
          return <ellipse key={i} cx={m.x + Math.cos(a) * r * 0.45} cy={m.y + Math.sin(a) * r * 0.45} rx={r * 0.5} ry={r * 0.26} transform={`rotate(${(a * 180) / Math.PI} ${m.x + Math.cos(a) * r * 0.45} ${m.y + Math.sin(a) * r * 0.45})`} fill={i % 2 ? "#6fa35a" : "#4f8a40"} />;
        })}
        <circle cx={m.x} cy={m.y} r={r * 0.22} fill="#8ab86f" />
      </g>
    );
  }
  if (m.kind === "text") {
    return (
      <text x={m.x} y={m.y} transform={rot} textAnchor="middle" dominantBaseline="middle" fontSize={m.size * 0.5} fontWeight={700} fill="#5c5442" letterSpacing={0.1 * u}>
        {m.text ?? ""}
      </text>
    );
  }
  if (m.kind === "logo") {
    const name = info ? pickText(info.name, locale) : m.text ?? "";
    return (
      <g transform={rot}>
        {info?.logoUrl ? (
          <image href={info.logoUrl} x={m.x - r} y={m.y - r} width={m.size} height={m.size} preserveAspectRatio="xMidYMid meet" />
        ) : (
          <text x={m.x} y={m.y} textAnchor="middle" dominantBaseline="middle" fontSize={m.size * 0.42} fontWeight={800} fill="#8a5a00" style={{ fontFamily: "Georgia, serif" }}>
            {name}
          </text>
        )}
      </g>
    );
  }
  return (
    <g transform={rot}>
      <circle cx={m.x} cy={m.y} r={r} fill="#fff" stroke="#c8901c" strokeWidth={r * 0.16} />
      <Glyph name={m.kind} x={m.x} y={m.y} size={m.size * 0.6} color="#7a5308" />
      {m.text && (
        <text x={m.x} y={m.y + r + 0.9 * u} textAnchor="middle" fontSize={Math.max(5, 0.9 * u)} fontWeight={700} fill="#5c5442">
          {m.text}
        </text>
      )}
    </g>
  );
}

export function FloorArt({ floor, stores, locale, uid, highlight, dim = false, selectedId, editor = false, route, you, children }: FloorArtProps) {
  const u = floor.unitsPerMeter;
  const outline = floor.outline.length >= 3 ? floor.outline : null;
  const order = (z: Zone) => (z.type === "qr" ? 2 : z.type === "store" || z.type === "empty" ? 0 : 1);
  const zones = [...floor.zones].sort((a, b) => order(a) - order(b));

  return (
    <g>
      <defs>
        <linearGradient id={`${uid}-marble`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fdfaf4" />
          <stop offset="0.55" stopColor="#f4ede1" />
          <stop offset="1" stopColor="#ebe1cf" />
        </linearGradient>
        <filter id={`${uid}-grain`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.012 0.03" numOctaves="3" seed="7" />
          <feColorMatrix values="0 0 0 0 0.55  0 0 0 0 0.47  0 0 0 0 0.33  0 0 0 0.09 0" />
          <feComposite in2="SourceGraphic" operator="in" />
        </filter>
        <linearGradient id={`${uid}-card`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#f8f3ea" />
        </linearGradient>
        <linearGradient id={`${uid}-gold`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#e7b54a" />
          <stop offset="0.6" stopColor="#c8901c" />
          <stop offset="1" stopColor="#9c6a10" />
        </linearGradient>
        <filter id={`${uid}-shadow`} x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy={0.35 * u} stdDeviation={0.45 * u} floodColor="#6b5320" floodOpacity="0.2" />
        </filter>
        <filter id={`${uid}-glow`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={0.5 * u} />
        </filter>
        <pattern id={`${uid}-grid`} width={u} height={u} patternUnits="userSpaceOnUse">
          <path d={`M${u} 0H0V${u}`} fill="none" stroke="#e4dacb" strokeWidth={0.04 * u} />
        </pattern>
      </defs>

      {outline ? (
        <>
          <polygon points={poly(outline)} fill="#d9ccb3" transform={`translate(0 ${0.5 * u})`} opacity={0.6} filter={`url(#${uid}-glow)`} />
          <polygon points={poly(outline)} fill={`url(#${uid}-marble)`} />
          <polygon points={poly(outline)} fill="#fff" filter={`url(#${uid}-grain)`} />
          {editor && <polygon points={poly(outline)} fill={`url(#${uid}-grid)`} />}
          <polygon points={poly(outline)} fill="none" stroke="#b6a587" strokeWidth={0.7 * u} strokeLinejoin="round" />
          <polygon points={poly(outline)} fill="none" stroke="#efe6d3" strokeWidth={0.18 * u} strokeLinejoin="round" />
        </>
      ) : (
        editor && <rect x={0} y={0} width={floor.width} height={floor.height} fill={`url(#${uid}-grid)`} />
      )}

      {floor.background && <image href={floor.background.url} x={0} y={0} width={floor.width} height={floor.height} opacity={floor.background.opacity} preserveAspectRatio="xMidYMid meet" />}

      {editor && (
        <g>
          {floor.paths.edges.map(([a, b]) => {
            const na = floor.paths.nodes.find((n) => n.id === a);
            const nb = floor.paths.nodes.find((n) => n.id === b);
            if (!na || !nb) return null;
            return <line key={`${a}-${b}`} x1={na.x} y1={na.y} x2={nb.x} y2={nb.y} stroke="#8d8676" strokeWidth={0.25 * u} strokeDasharray={`${0.1 * u} ${0.7 * u}`} strokeLinecap="round" />;
          })}
        </g>
      )}

      {zones.map((z) => (
        <ZoneShape
          key={z.id}
          z={z}
          floor={floor}
          info={z.storeId ? stores.get(z.storeId) : undefined}
          locale={locale}
          uid={uid}
          hl={!!highlight?.has(z.id)}
          sel={selectedId === z.id}
          dim={dim}
          editor={editor}
        />
      ))}

      {floor.markers.map((m) => (
        <MarkerShape key={m.id} m={m} floor={floor} info={m.storeId ? stores.get(m.storeId) : undefined} locale={locale} uid={uid} />
      ))}

      {route && route.length > 1 && (
        <g pointerEvents="none">
          <polyline points={poly(route)} fill="none" stroke="#f5a524" strokeWidth={1.6 * u} strokeLinecap="round" strokeLinejoin="round" opacity={0.35} filter={`url(#${uid}-glow)`} />
          <polyline points={poly(route)} fill="none" stroke="#c8901c" strokeWidth={0.55 * u} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${0.05 * u} ${1.2 * u}`} className="map-route-flow" style={{ ["--dash" as string]: `${1.25 * u}px` }} />
        </g>
      )}
      {you && (
        <g pointerEvents="none">
          <circle cx={you[0]} cy={you[1]} r={2.2 * u} fill="#2f6fde" opacity={0.18} className="map-pulse" />
          <circle cx={you[0]} cy={you[1]} r={0.9 * u} fill="#2f6fde" stroke="#fff" strokeWidth={0.4 * u} />
        </g>
      )}
      {children}
    </g>
  );
}

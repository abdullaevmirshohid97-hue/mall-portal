// Demo data for the pilot (Stage 3): the TZ categories, made-up stores on three
// floors and a draft map that the superadmin then reviews and publishes.
//   npm run demo:map            # only when the map is still empty
//   npm run demo:map -- --force # replace the current draft's drawing
// Store names are invented on purpose: real tenants upload their own names and logos.
// Connects as db_migrator (the schema owner); writes one audit row.
import "dotenv/config";
import { parseArgs } from "node:util";
import { Client } from "pg";
import { buildSearchText, completeness } from "../src/lib/catalog";
import { checkMap } from "../src/lib/map/check";
import { newFloor, parseMapDoc, type Floor, type MapDoc, type Marker, type Zone } from "../src/lib/map/doc";
import { rect, type Point } from "../src/lib/map/geometry";

const { values } = parseArgs({ options: { force: { type: "boolean", default: false } } });
const db = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });

const CATEGORIES: [slug: string, uz: string, cy: string, ru: string][] = [
  ["erkaklar-kiyimi", "Erkaklar kiyimi", "Эркаклар кийими", "Мужская одежда"],
  ["ayollar-kiyimi", "Ayollar kiyimi", "Аёллар кийими", "Женская одежда"],
  ["bolalar-kiyimi", "Bolalar kiyimi", "Болалар кийими", "Детская одежда"],
  ["oyoq-kiyim", "Oyoq kiyimlari", "Оёқ кийимлари", "Обувь"],
  ["kosmetika", "Kosmetika", "Косметика", "Косметика"],
  ["aksessuarlar", "Aksessuarlar", "Аксессуарлар", "Аксессуары"],
  ["ayollar-ichki-kiyimi", "Ayollar ichki kiyimi", "Аёллар ички кийими", "Женское бельё"],
  ["boshqa", "Boshqa tovar va xizmatlar", "Бошқа товар ва хизматлар", "Другие товары и услуги"],
];

// [unit, name, category slug] per floor, in drawing order: 8 top, 4 middle, 7 bottom.
const FLOORS: { level: number; name: [string, string, string]; stores: [string, string, string][] }[] = [
  {
    level: 1,
    name: ["1-qavat", "1-қават", "1 этаж"],
    stores: [
      ["A-101", "Bella", "ayollar-kiyimi"], ["A-102", "Mira", "ayollar-kiyimi"], ["A-103", "Velvet", "ayollar-ichki-kiyimi"], ["A-104", "", ""],
      ["A-105", "Oq Saroy", "erkaklar-kiyimi"], ["A-112", "Sharq Libos", "ayollar-kiyimi"], ["A-107", "Atlas", "erkaklar-kiyimi"], ["A-108", "NOVA", "aksessuarlar"],
      ["A-109", "Step", "oyoq-kiyim"], ["A-110", "Bella Intimo", "ayollar-ichki-kiyimi"], ["A-111", "Velo Sport", "oyoq-kiyim"], ["A-113", "Glam", "kosmetika"],
      ["A-114", "TechUz", "boshqa"], ["A-115", "Pixel", "boshqa"], ["A-116", "Smart Fix", "boshqa"], ["A-117", "Ruby", "aksessuarlar"],
      ["A-118", "Tilla", "aksessuarlar"], ["A-119", "Amir", "erkaklar-kiyimi"], ["A-120", "Moda Uyi", "ayollar-kiyimi"],
    ],
  },
  {
    level: 2,
    name: ["2-qavat", "2-қават", "2 этаж"],
    stores: [
      ["B-201", "Kids Joy", "bolalar-kiyimi"], ["B-202", "Toy Land", "boshqa"], ["B-203", "Mini Moda", "bolalar-kiyimi"], ["B-204", "Lumière", "kosmetika"],
      ["B-205", "Rosa", "kosmetika"], ["B-206", "Aroma", "kosmetika"], ["B-207", "Lace", "ayollar-ichki-kiyimi"], ["B-208", "Silk Room", "ayollar-ichki-kiyimi"],
      ["B-209", "Baby Step", "oyoq-kiyim"], ["B-210", "Sharq Poyabzal", "oyoq-kiyim"], ["B-211", "Optika", "aksessuarlar"], ["B-212", "Soat", "aksessuarlar"],
      ["B-213", "Kitob Olami", "boshqa"], ["B-214", "", ""], ["B-215", "Sport Line", "erkaklar-kiyimi"], ["B-216", "Denim", "erkaklar-kiyimi"],
      ["B-217", "Gul Bozor", "boshqa"], ["B-218", "Charm", "aksessuarlar"], ["B-219", "Nafis", "ayollar-kiyimi"],
    ],
  },
  {
    level: 3,
    name: ["3-qavat", "3-қават", "3 этаж"],
    stores: [
      ["C-301", "Velour", "ayollar-kiyimi"], ["C-302", "Classic", "erkaklar-kiyimi"], ["C-303", "Ipak Yo'li", "ayollar-kiyimi"], ["C-304", "Atlas Home", "boshqa"],
      ["C-305", "Choyxona", "boshqa"], ["C-306", "Burger Bar", "boshqa"], ["C-307", "Lavash", "boshqa"], ["C-308", "Kofe", "boshqa"],
      ["C-309", "Kino", "boshqa"], ["C-310", "O'yingoh", "boshqa"], ["C-311", "Pizza", "boshqa"], ["C-312", "Sushi", "boshqa"],
      ["C-313", "Muzqaymoq", "boshqa"], ["C-314", "Shirinlik", "boshqa"], ["C-315", "", ""], ["C-316", "Lagman", "boshqa"],
      ["C-317", "Somsa", "boshqa"], ["C-318", "Fresh", "boshqa"], ["C-319", "Tea House", "boshqa"],
    ],
  },
];

// Slots on a 120 m × 76 m plan (10 units = 1 m), like the approved mockup.
const SLOTS: [number, number, number, number][] = [
  [70, 60, 130, 170], [210, 60, 120, 170], [340, 60, 110, 170], [460, 60, 110, 170],
  [620, 60, 120, 170], [750, 60, 130, 170], [890, 60, 120, 170], [1020, 60, 120, 170],
  [120, 330, 140, 140], [270, 330, 140, 140], [800, 330, 130, 140], [940, 330, 130, 140],
  [70, 540, 130, 150], [210, 540, 120, 150], [340, 540, 110, 150],
  [650, 540, 120, 150], [780, 540, 110, 150], [900, 540, 110, 150], [1020, 540, 120, 150],
];

const OUTLINE: Point[] = [[70, 40], [1130, 40], [1170, 80], [1170, 680], [1130, 720], [70, 720], [30, 680], [30, 80]];

function corridors(f: string): Floor["paths"] {
  const nodes: { id: string; x: number; y: number }[] = [];
  const edges: [string, string][] = [];
  const line = (prefix: string, pts: Point[]) => {
    pts.forEach(([x, y], i) => {
      const id = `${f}${prefix}${i}`;
      if (!nodes.some((n) => n.id === id)) nodes.push({ id, x, y });
      if (i) edges.push([`${f}${prefix}${i - 1}`, id]);
    });
  };
  const xs = [100, 200, 300, 400, 470, 545, 640, 720, 800, 900, 1000, 1100];
  line("t", xs.map((x) => [x, 262]));
  line("b", xs.map((x) => [x, 505]));
  // West and east columns (lifts, stairs), the centre link and the way to the south door.
  line("w", [[100, 366], [100, 436]]);
  edges.push([`${f}t0`, `${f}w0`], [`${f}w1`, `${f}b0`]);
  line("e", [[1100, 366], [1100, 436]]);
  edges.push([`${f}t11`, `${f}e0`], [`${f}e1`, `${f}b11`]);
  line("c", [[470, 330], [470, 400], [470, 470]]);
  edges.push([`${f}t4`, `${f}c0`], [`${f}c2`, `${f}b4`]);
  line("s", [[545, 560], [545, 620], [545, 690]]);
  edges.push([`${f}b5`, `${f}s0`]);
  return { nodes, edges };
}

function plants(f: string): Marker[] {
  const spots: Point[] = [[150, 262], [430, 262], [760, 262], [1050, 262], [150, 505], [700, 505], [1050, 505], [500, 600], [600, 600]];
  return spots.map(([x, y], i) => ({ id: `${f}p${i}`, kind: "plant", x, y: y + (i % 2 ? 24 : -24), size: 30, rotation: i * 37 }));
}

async function main() {
  await db.connect();
  const existing = await db.query("SELECT id, status FROM map_versions");
  if (existing.rows.length && !values.force) {
    console.error("The map already has versions. Use --force to replace the current draft's drawing.");
    process.exit(1);
  }
  await db.query("BEGIN");

  const catId = new Map<string, string>();
  for (const [slug, uz, cy, ru] of CATEGORIES) {
    const { rows } = await db.query(
      `INSERT INTO categories (slug, name) VALUES ($1, $2)
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [slug, JSON.stringify({ uz, cy, ru })],
    );
    catId.set(slug, rows[0].id);
  }

  const doc: MapDoc = { floors: [] };
  for (const f of FLOORS) {
    const zones: Zone[] = [];
    for (const [i, [unit, name, cat]] of f.stores.entries()) {
      const [x, y, w, h] = SLOTS[i];
      const id = `${unit.toLowerCase()}`;
      if (!name) {
        zones.push({ id, type: "empty", points: rect(x, y, w, h), storeId: null });
        continue;
      }
      // Reuse a store with this unit (e.g. Sharq Libos A-112), else create a demo one.
      const found = await db.query("SELECT id FROM stores WHERE unit = $1 LIMIT 1", [unit]);
      let storeId: string = found.rows[0]?.id;
      if (!storeId) {
        const card = {
          name: { uz: name, cy: name, ru: name },
          description: {},
          unit,
          phone: "+998712000000",
          telegram: undefined,
          openingHours: { daily: { open: "10:00", close: "22:00" } },
          logoUrl: null,
          categoryIds: [catId.get(cat)!],
        };
        const slug = `demo-${unit.toLowerCase()}`;
        const { rows } = await db.query(
          `INSERT INTO stores (slug, name, unit, phone, opening_hours, status, completeness, search_text, updated_at)
           VALUES ($1, $2, $3, $4, $5, 'published', $6, $7, now())
           ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, unit = EXCLUDED.unit RETURNING id`,
          [slug, JSON.stringify(card.name), unit, card.phone, JSON.stringify(card.openingHours), completeness(card), buildSearchText(card.name, unit)],
        );
        storeId = rows[0].id;
      }
      await db.query("INSERT INTO store_categories (store_id, category_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [storeId, catId.get(cat)]);
      zones.push({ id, type: "store", points: rect(x, y, w, h), storeId });
    }
    // Lifts on both walls, stairs west, two escalators east of the atrium (all linked across floors).
    zones.push(
      { id: `lw${f.level}`, type: "lift", points: rect(40, 330, 50, 62), connector: "gharb", label: { uz: "Lift", cy: "Лифт", ru: "Лифт" } },
      { id: `le${f.level}`, type: "lift", points: rect(1110, 330, 50, 62), connector: "sharq", label: { uz: "Lift", cy: "Лифт", ru: "Лифт" } },
      { id: `sw${f.level}`, type: "stairs", points: rect(40, 400, 50, 70), connector: "gharb-zina" },
      { id: `e1${f.level}`, type: "escalator", points: rect(600, 340, 34, 130), connector: "markaz" },
      { id: `e2${f.level}`, type: "escalator", points: rect(640, 340, 34, 130), connector: "markaz" },
    );
    if (f.level === 1) {
      zones.push(
        { id: "kirish-janub", type: "entrance", points: rect(505, 698, 90, 22), label: { uz: "Janubiy kirish", cy: "Жанубий кириш", ru: "Южный вход" } },
        { id: "qr-janub", type: "qr", points: rect(565, 640, 18, 18), label: { uz: "QR · kirish", cy: "QR · кириш", ru: "QR · вход" } },
      );
    }
    const markers: Marker[] = [
      ...plants(`f${f.level}-`),
      { id: `wc${f.level}`, kind: "wc", x: 1135, y: 500, size: 26, rotation: 0 },
      f.level === 1
        ? { id: "favvora1", kind: "fountain", x: 530, y: 384, size: 92, rotation: 0, text: "Atrium" }
        : { id: `info${f.level}`, kind: "info", x: 545, y: 400, size: 30, rotation: 0, text: "Atrium" },
      { id: `atm${f.level}`, kind: "atm", x: 230, y: 505, size: 22, rotation: 0 },
    ];
    if (f.level === 2) markers.push({ id: "kids2", kind: "kids", x: 860, y: 505, size: 24, rotation: 0 }, { id: "prayer2", kind: "prayer", x: 65, y: 505, size: 24, rotation: 0 });
    if (f.level === 3) markers.push({ id: "cafe3", kind: "cafe", x: 860, y: 505, size: 24, rotation: 0 });
    doc.floors.push({
      ...newFloor(`f${f.level}`, f.level),
      name: { uz: f.name[0], cy: f.name[1], ru: f.name[2] },
      outline: OUTLINE,
      zones,
      markers,
      paths: corridors(`f${f.level}-`),
    });
  }

  const parsed = parseMapDoc(doc);
  if (!parsed.ok) throw new Error(`Demo map is invalid: ${parsed.error}`);
  const issues = checkMap(parsed.doc);
  console.log(`Checks: ${issues.length ? issues.map((i) => `${i.level}:${i.code}:${i.zoneIds?.join("+") ?? i.detail ?? ""}`).join(", ") : "none"}`);

  const draft = existing.rows.find((r) => r.status === "draft");
  let id: string;
  if (draft) {
    id = draft.id;
    await db.query("UPDATE map_versions SET doc = $2, revision = revision + 1, updated_at = now() WHERE id = $1", [id, JSON.stringify(parsed.doc)]);
  } else {
    const { rows } = await db.query(
      `INSERT INTO map_versions (number, status, doc, author_id, updated_at)
       VALUES (COALESCE((SELECT max(number) FROM map_versions), 0) + 1, 'draft', $1, 'seed-demo-map', now()) RETURNING id`,
      [JSON.stringify(parsed.doc)],
    );
    id = rows[0].id;
  }
  await db.query(
    `INSERT INTO audit_log (actor_id, actor_kind, action, entity, entity_id, after) VALUES ('seed-demo-map', 'system', 'map.seed.demo', 'map', $1, $2)`,
    [id, JSON.stringify({ floors: parsed.doc.floors.length, zones: parsed.doc.floors.reduce((n, f) => n + f.zones.length, 0) })],
  );
  await db.query("COMMIT");
  console.log(`Draft ${id} ready: open the admin map editor, check and publish it.`);
}

main()
  .catch(async (e) => {
    await db.query("ROLLBACK").catch(() => {});
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.end());

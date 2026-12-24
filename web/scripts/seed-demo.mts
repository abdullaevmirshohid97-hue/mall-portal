// Demo data for a test server (Phase 5 B): products with drawn pictures, stock,
// promotions, store staff and a month of till sales in six of the demo stores
// that `npm run demo:map` makes. No real people, phones or brands.
//   npm run demo:map && npm run demo:seed
// Only stores whose slug starts with "demo-" are touched, and a store that already
// has products is skipped, so a second run changes nothing.
// Connects as db_migrator (the schema owner) and writes photos to MEDIA_ROOT.
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { Client } from "pg";
import sharp from "sharp";
import { inspectImage, writeImageFiles } from "../src/server/media";
import { hashPin } from "../src/server/till";
import { buildSearchText } from "../src/lib/catalog";
import { DEFAULT_ROLES, TILL_METHODS, kpiFor } from "../src/lib/till";

const db = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
type Item = [uz: string, cy: string, ru: string, price: number, sale: number | null, sizes: string[], color: string];
const CLOTH = ["S", "M", "L"];
const SHOES = ["38", "40", "42"];
const STORES: Record<string, Item[]> = {
  "demo-a-101": [
    ["Ipak ko'ylak", "Ипак кўйлак", "Шёлковое платье", 620_000, 540_000, CLOTH, "#b4536a"],
    ["Zig'ir bluzka", "Зиғир блузка", "Льняная блузка", 285_000, null, CLOTH, "#7d9d8c"],
    ["Plisse yubka", "Плиссе юбка", "Юбка плиссе", 310_000, null, CLOTH, "#51639c"],
  ],
  "demo-a-105": [
    ["Klassik kostyum", "Классик костюм", "Классический костюм", 1_850_000, 1_590_000, CLOTH, "#2f3b52"],
    ["Paxta ko'ylak", "Пахта кўйлак", "Хлопковая рубашка", 260_000, null, CLOTH, "#6f93b8"],
    ["Charm kamar", "Чарм камар", "Кожаный ремень", 190_000, null, [], "#7a4f33"],
  ],
  "demo-a-109": [
    ["Yugurish krossovkasi", "Югуриш кроссовкаси", "Кроссовки для бега", 690_000, 590_000, SHOES, "#d27b3b"],
    ["Charm tufli", "Чарм туфли", "Кожаные туфли", 840_000, null, SHOES, "#4b3328"],
  ],
  "demo-a-113": [
    ["Yuz kremi 50 ml", "Юз креми 50 мл", "Крем для лица 50 мл", 145_000, null, [], "#d9a7b0"],
    ["Atir 100 ml", "Атир 100 мл", "Парфюм 100 мл", 480_000, 420_000, [], "#8f6bb0"],
  ],
  "demo-b-203": [
    ["Bolalar kombinezoni", "Болалар комбинезони", "Детский комбинезон", 330_000, null, ["92", "98", "104"], "#e0a83e"],
    ["Bolalar futbolkasi", "Болалар футболкаси", "Детская футболка", 95_000, 79_000, ["92", "98", "104"], "#4f9d6a"],
  ],
  "demo-b-212": [
    ["Qo'l soati", "Қўл соати", "Наручные часы", 1_200_000, null, [], "#54616e"],
    ["Quyosh ko'zoynagi", "Қуёш кўзойнаги", "Солнцезащитные очки", 270_000, 230_000, [], "#c9963b"],
  ],
};
const SELLERS = ["Namuna Sotuvchi 1", "Namuna Sotuvchi 2"];

/** A plain studio-like picture with the item's name: clearly a sample, not a real photo. */
async function picture(title: string, color: string): Promise<Buffer> {
  const safe = title.replace(/[<>&]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="2000">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6f3ee"/><stop offset="1" stop-color="#ddd6cb"/></linearGradient></defs>
    <rect width="1600" height="2000" fill="url(#g)"/><ellipse cx="800" cy="1500" rx="470" ry="46" fill="#00000022"/>
    <rect x="450" y="480" width="700" height="1000" rx="90" fill="${color}"/><rect x="520" y="560" width="560" height="26" rx="13" fill="#ffffff55"/>
    <text x="800" y="1720" font-family="sans-serif" font-size="84" text-anchor="middle" fill="#2b2b2b">${safe}</text>
    <text x="800" y="1820" font-family="sans-serif" font-size="46" text-anchor="middle" fill="#777">NAMUNA</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer();
}

async function main() {
  await db.connect();
  let made = 0;
  for (const [slug, items] of Object.entries(STORES)) {
    const store = (await db.query("SELECT id, unit FROM stores WHERE slug = $1", [slug])).rows[0] as { id: string; unit: string } | undefined;
    if (!store) {
      console.log(`${slug}: no such store (run demo:map first), skipped`);
      continue;
    }
    if ((await db.query("SELECT 1 FROM products WHERE store_id = $1 LIMIT 1", [store.id])).rowCount) {
      console.log(`${slug}: already has products, skipped`);
      continue;
    }
    // Pictures first: they are slow and need no transaction.
    const pictures = await Promise.all(
      items.map(async (i) => {
        const buffer = await picture(i[0], i[6]);
        const checked = await inspectImage(buffer);
        if (!checked.ok) throw new Error(`sample picture refused: ${checked.error}`);
        const id = randomUUID();
        await writeImageFiles(store.id, id, buffer, checked.image);
        return { id, image: checked.image };
      }),
    );
    await db.query("BEGIN");
    // Act as mall staff for this transaction: samples need no review by hand.
    await db.query("SELECT set_config('app.is_mall_staff', 'true', true)");
    await db.query(
      `INSERT INTO store_permissions (store_id, can_view_sales, can_promo_code, updated_at) VALUES ($1, true, true, now())
       ON CONFLICT (store_id) DO UPDATE SET can_view_sales = true`,
      [store.id],
    );
    const category = (await db.query("SELECT category_id FROM store_categories WHERE store_id = $1 LIMIT 1", [store.id])).rows[0]?.category_id ?? null;
    const sellable: { product: string; variant: string; title: string; label: string | null; price: number }[] = [];
    const products: string[] = [];
    for (const [n, [uz, cy, ru, price, sale, sizes]] of items.entries()) {
      const name = { uz, cy, ru };
      const id = (
        await db.query(
          `INSERT INTO products (store_id, category_id, name, price_uzs, sale_price_uzs, status, position, search_text, updated_at)
           VALUES ($1, $2, $3, $4, $5, 'published', $6, $7, now()) RETURNING id`,
          [store.id, category, JSON.stringify(name), price, sale, n, buildSearchText(name)],
        )
      ).rows[0].id as string;
      products.push(id);
      const p = pictures[n];
      await db.query(
        "INSERT INTO product_images (id, product_id, store_id, position, width, height, bytes, format, widths) VALUES ($1, $2, $3, 0, $4, $5, $6, $7, $8)",
        [p.id, id, store.id, p.image.width, p.image.height, p.image.bytes, p.image.format, p.image.widths],
      );
      // A trigger made the default variant; sized goods use their own ones.
      const standard = (await db.query("SELECT id FROM product_variants WHERE product_id = $1", [id])).rows[0].id as string;
      const variants: { id: string; label: string | null }[] = [];
      if (sizes.length === 0) variants.push({ id: standard, label: null });
      for (const [k, size] of sizes.entries()) {
        const v = (await db.query("INSERT INTO product_variants (product_id, store_id, size, position) VALUES ($1, $2, $3, $4) RETURNING id", [id, store.id, size, k + 1])).rows[0].id;
        variants.push({ id: v, label: size });
      }
      for (const v of variants) {
        await db.query("INSERT INTO stock_movements (store_id, variant_id, kind, qty, batch_no, unit_cost_uzs, received_on) VALUES ($1, $2, 'receipt', 40, 'DEMO-1', $3, CURRENT_DATE - 35)", [store.id, v.id, Math.round((price * 0.6) / 1000) * 1000]);
        sellable.push({ product: id, variant: v.id, title: uz, label: v.label, price: sale ?? price });
      }
    }
    const promo = (
      await db.query(
        `INSERT INTO promotions (store_id, title, terms, starts_at, ends_at, status, updated_at)
         VALUES ($1, $2, $3, now() - interval '1 day', now() + interval '45 days', 'published', now()) RETURNING id`,
        [store.id, JSON.stringify({ uz: "Mavsumiy chegirma", cy: "Мавсумий чегирма", ru: "Сезонная скидка" }), JSON.stringify({ uz: "Tanlangan tovarlarga", cy: "Танланган товарларга", ru: "На выбранные товары" })],
      )
    ).rows[0].id;
    for (const [n, i] of items.entries()) if (i[4]) await db.query("INSERT INTO promotion_products (promotion_id, product_id) VALUES ($1, $2)", [promo, products[n]]);

    // Sellers get random PINs nobody knows: the store owner sets a new one to try the till.
    const r = DEFAULT_ROLES.cashier;
    const role = (
      await db.query("INSERT INTO store_roles (store_id, key, name, can_sell, can_discount, discount_limit_pct, can_return) VALUES ($1, 'cashier', 'cashier', $2, $3, $4, $5) RETURNING id", [store.id, r.canSell, r.canDiscount, r.discountLimitPct, r.canReturn])
    ).rows[0].id;
    const staff: string[] = [];
    for (const name of SELLERS) {
      staff.push((await db.query("INSERT INTO store_staff (store_id, role_id, name, pin_hash, pay_type, base_salary_uzs, kpi_percent) VALUES ($1, $2, $3, $4, 'both', 2500000, 2) RETURNING id", [store.id, role, name, await hashPin(randomBytes(12).toString("hex"))])).rows[0].id);
    }
    for (let day = 28; day >= 0; day--) {
      const s = sellable[(day * 5) % sellable.length];
      const qty = day % 6 === 0 ? 2 : 1;
      const total = s.price * qty;
      const at = `now() - interval '${day} days' - interval '${(day * 7) % 5} hours'`;
      const saleId = (
        await db.query(
          `INSERT INTO sales (store_id, channel, payment_method, subtotal_uzs, total_uzs, staff_id, idem_key, kpi_percent, kpi_uzs, created_at)
           VALUES ($1, 'till', $2, $3, $3, $4, $5, 2, $6, ${at}) RETURNING id`,
          [store.id, TILL_METHODS[day % TILL_METHODS.length], total, staff[day % staff.length], `demo-${randomUUID()}`, kpiFor(total, 200)],
        )
      ).rows[0].id;
      await db.query("INSERT INTO sale_items (sale_id, store_id, product_id, variant_id, title, variant_label, unit_price_uzs, qty, line_uzs) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)", [saleId, store.id, s.product, s.variant, s.title, s.label, s.price, qty, total]);
      await db.query("INSERT INTO stock_movements (store_id, variant_id, kind, qty, ref_type, ref_id) VALUES ($1, $2, 'sale', $3, 'sale', $4)", [store.id, s.variant, -qty, saleId]);
    }
    await db.query("INSERT INTO audit_log (actor_id, actor_kind, action, entity, entity_id, store_id, after) VALUES ('seed-demo', 'system', 'demo.seed', 'store', $1, $2, $3)", [store.id, store.id, JSON.stringify({ products: items.length, sales: 29 })]);
    await db.query("COMMIT");
    made++;
    console.log(`${slug}: ${items.length} products, 1 promotion, 2 sellers, 29 sales`);
  }
  console.log(`Demo data ready in ${made} store(s).`);
}

main()
  .catch(async (e) => {
    await db.query("ROLLBACK").catch(() => {});
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.end());

// Removes what a DB test created for one store (the audit log is append-only and stays) (tests run against the
// shared local database, so leftovers would show up in the dev app and in
// mall-wide reports). Child rows first; the owner role runs it.
import type { Client } from "pg";

const BY_STORE = [
  "DELETE FROM campaigns WHERE store_id = $1",
  "DELETE FROM reviews WHERE store_id = $1",
  "DELETE FROM return_items WHERE store_id = $1",
  "DELETE FROM returns WHERE store_id = $1",
  "DELETE FROM return_policies WHERE store_id = $1",
  "DELETE FROM fiscal_receipts WHERE store_id = $1",
  "DELETE FROM serial_sales WHERE store_id = $1",
  "DELETE FROM product_serials WHERE store_id = $1",
  "DELETE FROM sale_items WHERE store_id = $1",
  "DELETE FROM sales WHERE store_id = $1",
  "DELETE FROM store_staff WHERE store_id = $1",
  "DELETE FROM store_roles WHERE store_id = $1",
  "DELETE FROM payment_transactions WHERE store_id = $1",
  "DELETE FROM payments WHERE store_id = $1",
  "DELETE FROM order_items WHERE store_id = $1",
  "DELETE FROM orders WHERE store_id = $1",
  "DELETE FROM stock_movements WHERE store_id = $1",
  "DELETE FROM stock_levels WHERE store_id = $1",
  "DELETE FROM product_variants WHERE store_id = $1",
  "DELETE FROM products WHERE store_id = $1",
  "DELETE FROM store_permissions WHERE store_id = $1",
  "DELETE FROM stores WHERE id = $1",
];

export async function dropTestStore(owner: Client, storeId: string): Promise<void> {
  for (const sql of BY_STORE) await owner.query(sql, [storeId]).catch((e: Error) => console.warn(sql, e.message));
}

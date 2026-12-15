import { normalizeName } from '../receipts/text';
import type { ProductHistory } from './suggest';
import { dayNumber } from './suggest';

type PurchaseRow = {
  item_key: string;
  item_name: string;
  purchased_on: string;
  store_id: string | null;
  unit_price: number | null;
};

/**
 * Junta las compras (una fila por producto y día) en un historial por producto, con su categoría
 * (la que el hogar le puso a un artículo del mismo nombre), y la tienda y el precio de la última vez
 * que se compró con precio.
 */
export function buildProducts(
  purchases: readonly PurchaseRow[],
  categories: readonly { name: string; category: string }[],
  storeNames: ReadonlyMap<string, string>,
): ProductHistory[] {
  const categoryOf = new Map<string, string>();
  for (const c of categories) categoryOf.set(normalizeName(c.name), c.category);

  const byKey = new Map<string, ProductHistory & { lastDay: number; pricedDay: number }>();
  for (const p of purchases) {
    const day = dayNumber(p.purchased_on);
    const entry = byKey.get(p.item_key) ?? {
      itemKey: p.item_key,
      name: p.item_name,
      category: categoryOf.get(p.item_key) ?? null,
      days: [],
      lastStoreName: null,
      lastPrice: null,
      lastDay: -Infinity,
      pricedDay: -Infinity,
    };
    entry.days.push(day);
    if (day >= entry.lastDay) {
      entry.lastDay = day;
      entry.name = p.item_name; // la forma más reciente de escribirlo
    }
    if (p.unit_price !== null && day >= entry.pricedDay) {
      entry.pricedDay = day;
      entry.lastPrice = p.unit_price;
      entry.lastStoreName = (p.store_id && storeNames.get(p.store_id)) || null;
    }
    byKey.set(p.item_key, entry);
  }
  return [...byKey.values()].map(({ lastDay: _a, pricedDay: _b, ...product }) => product);
}

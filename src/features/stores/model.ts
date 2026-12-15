export const STORE_KINDS = ['supermercado', 'club', 'mercado', 'tienda', 'conveniencia'] as const;
export type StoreKind = (typeof STORE_KINDS)[number];

export const STORE_KIND_LABELS: Record<StoreKind, string> = {
  supermercado: 'Supermercado',
  club: 'Club de precios',
  mercado: 'Mercado',
  tienda: 'Tienda de la esquina',
  conveniencia: 'Conveniencia',
};

export type Store = {
  id: string;
  /** null = del catálogo común. */
  household_id: string | null;
  slug: string | null;
  name: string;
  kind: StoreKind;
  deleted_at: string | null;
};

export type ItemStore = {
  id: string;
  item_id: string;
  store_id: string;
  household_id: string;
  price: number | null;
  /** Día en que se vio el precio, `YYYY-MM-DD` (día local de quien lo capturó). */
  price_date: string | null;
  deleted_at: string | null;
};

const NOT_HEX = /[^0-9a-f]/gi;

/**
 * Id determinista del renglón (artículo, tienda): el XOR de los dos uuid. Dos teléfonos que ligan
 * el mismo artículo a la misma tienda sin conexión generan la misma fila, y al subir se mezclan
 * en lugar de chocar con la restricción de unicidad.
 */
export function itemStoreId(itemId: string, storeId: string): string {
  const a = itemId.replace(NOT_HEX, '').toLowerCase();
  const b = storeId.replace(NOT_HEX, '').toLowerCase();
  if (a.length !== 32 || b.length !== 32) throw new Error('uuid inválido');
  let out = '';
  for (let i = 0; i < 32; i++) out += (parseInt(a[i]!, 16) ^ parseInt(b[i]!, 16)).toString(16);
  return `${out.slice(0, 8)}-${out.slice(8, 12)}-${out.slice(12, 16)}-${out.slice(16, 20)}-${out.slice(20)}`;
}

/** `$1,234.50`. */
export function formatMxn(amount: number): string {
  const [whole, cents] = Math.abs(amount).toFixed(2).split('.');
  const grouped = whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${amount < 0 ? '-' : ''}$${grouped}.${cents}`;
}

export const MAX_PRICE = 999_999.99;

/**
 * Lee un precio escrito a mano. Acepta `38.5`, `38,50`, `$1,234.50` y `1234`. Una coma seguida de
 * exactamente 3 dígitos es separador de miles; seguida de 1 o 2 es decimal. Devuelve null si no es
 * un monto válido (negativo, vacío, texto, más de 2 decimales o fuera de rango).
 */
export function parsePrice(text: string): number | null {
  let s = text.replace(/[\s$]/g, '');
  if (s === '') return null;
  if (s.includes(',') && s.includes('.')) {
    s = s.replace(/,/g, '');
  } else if (s.includes(',')) {
    s = /^\d+,\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '');
  }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const value = Number(s);
  return Number.isFinite(value) && value <= MAX_PRICE ? Math.round(value * 100) / 100 : null;
}

/** Fecha local `YYYY-MM-DD`. */
export function localDate(now: Date = new Date()): string {
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${m}-${d}`;
}

function dayNumber(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Math.floor(Date.UTC(y!, m! - 1, d!) / 86_400_000);
}

/** "hoy", "ayer", "hace 5 días", "hace 3 semanas", "hace 4 meses", "hace más de un año". */
export function priceAge(priceDate: string, today: string): string {
  const days = dayNumber(today) - dayNumber(priceDate);
  if (days <= 0) return 'hoy';
  if (days === 1) return 'ayer';
  if (days < 14) return `hace ${days} días`;
  if (days < 60) return `hace ${Math.floor(days / 7)} semanas`;
  if (days < 365) return `hace ${Math.floor(days / 30)} meses`;
  return 'hace más de un año';
}

/** Un precio de más de 90 días se marca como posiblemente desactualizado. */
export const STALE_PRICE_DAYS = 90;

export function isStalePrice(priceDate: string, today: string): boolean {
  return dayNumber(today) - dayNumber(priceDate) > STALE_PRICE_DAYS;
}

export type TotalLine = { quantity: number; price: number | null };

/**
 * Total estimado de lo pendiente en una tienda: cantidad × precio de los renglones con precio.
 * Los que no tienen precio no suman (y se cuentan aparte para decirlo en pantalla).
 */
export function estimateTotal(lines: readonly TotalLine[]): {
  total: number;
  priced: number;
  unpriced: number;
} {
  let cents = 0;
  let priced = 0;
  for (const line of lines) {
    if (line.price === null) continue;
    cents += Math.round(line.quantity * line.price * 100);
    priced += 1;
  }
  return { total: cents / 100, priced, unpriced: lines.length - priced };
}

/** Normaliza un nombre de tienda para compararlo ("  COSTCO " == "costco"). */
export function normalizeStoreName(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** ¿Ya existe una tienda (del catálogo o propia) con ese nombre? */
export function findStoreByName(stores: readonly Store[], name: string): Store | undefined {
  const wanted = normalizeStoreName(name);
  return stores.find((s) => s.deleted_at === null && normalizeStoreName(s.name) === wanted);
}

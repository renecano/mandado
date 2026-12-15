import type { Series } from './backtest';

/**
 * Lector de "The Complete Journey" (dunnhumby). Un "producto" es el COMMODITY_DESC (p. ej.
 * "FLUID MILK PRODUCTS"): los PRODUCT_ID individuales son marcas y presentaciones, demasiado
 * finos para que un hogar los repita en dos años. La categoría es el DEPARTMENT.
 */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

export type ProductInfo = { commodity: string; department: string };

export function parseProducts(lines: Iterable<string>): Map<string, ProductInfo> {
  const map = new Map<string, ProductInfo>();
  let cols: Record<string, number> | null = null;
  for (const line of lines) {
    if (line.trim() === '') continue;
    const cells = splitCsvLine(line);
    if (!cols) {
      cols = Object.fromEntries(cells.map((c, i) => [c.trim().toUpperCase(), i]));
      continue;
    }
    const id = cells[cols.PRODUCT_ID!];
    const commodity = cells[cols.COMMODITY_DESC!]?.trim();
    const department = cells[cols.DEPARTMENT!]?.trim();
    if (id && commodity) map.set(id, { commodity, department: department || 'UNKNOWN' });
  }
  return map;
}

/** Departamentos que no son compras de abarrotes del hogar (cupones, gasolina, etc.). */
const EXCLUDED_DEPARTMENTS = new Set([
  'COUPON',
  'KIOSK-GAS',
  'UNKNOWN',
  'MISSING',
  'NO COMMODITY DESCRIPTION',
]);

export function buildSeries(
  transactionLines: Iterable<string>,
  products: Map<string, ProductInfo>,
): { series: Series[]; dataEnd: number } {
  const days = new Map<string, { category: string; days: Set<number> }>();
  let cols: Record<string, number> | null = null;
  let dataEnd = 0;
  for (const line of transactionLines) {
    if (line.trim() === '') continue;
    const cells = line.split(',');
    if (!cols) {
      cols = Object.fromEntries(cells.map((c, i) => [c.trim().toUpperCase(), i]));
      continue;
    }
    const info = products.get(cells[cols.PRODUCT_ID!] ?? '');
    if (!info || EXCLUDED_DEPARTMENTS.has(info.department)) continue;
    const quantity = Number(cells[cols.QUANTITY!]);
    if (!(quantity > 0)) continue; // devoluciones
    const day = Number(cells[cols.DAY!]);
    if (!Number.isFinite(day)) continue;
    dataEnd = Math.max(dataEnd, day);
    const key = `${cells[cols.HOUSEHOLD_KEY!]}|${info.commodity}`;
    const entry = days.get(key) ?? { category: info.department, days: new Set<number>() };
    entry.days.add(day);
    days.set(key, entry);
  }
  return {
    series: [...days.entries()].map(([key, v]) => ({
      key,
      category: v.category,
      days: [...v.days].sort((a, b) => a - b),
    })),
    dataEnd,
  };
}

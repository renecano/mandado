import type { ParsedLine, ParsedReceipt, Row } from './model';
import type { LineMatch, PendingItem } from './match';
import { normalizeName } from './text';

/**
 * LÍNEA BASE para la evaluación: lo más simple que podría funcionar, sin corrección de OCR ni
 * emparejamiento difuso. Sirve para medir cuánto aporta el lector real.
 *
 *  - tienda: el nombre comercial aparece tal cual en alguna fila
 *  - fecha: la primera dd/mm/aaaa
 *  - total: el último importe de una fila que empieza con TOTAL
 *  - renglones: "texto  importe" al final de la fila
 *  - emparejamiento: el nombre del artículo aparece completo, palabra por palabra, en el renglón
 */
const NAMES: readonly [string, string][] = [
  ['sams-club', 'sams club'],
  ['bodega-aurrera', 'bodega aurrera'],
  ['costco', 'costco'],
  ['soriana', 'soriana'],
  ['chedraui', 'chedraui'],
  ['la-comer', 'la comer'],
  ['garis', 'garis'],
  ['oxxo', 'oxxo'],
  ['walmart', 'walmart'],
];

export function baselineParse(rows: readonly Row[]): ParsedReceipt {
  const norm = rows.map((r) => normalizeName(r.text));
  const store = NAMES.find(([, name]) => norm.some((n) => n.includes(name)))?.[0] ?? null;

  let date: string | null = null;
  for (const row of rows) {
    const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(row.text);
    if (m) {
      date = `${m[3]}-${m[2]}-${m[1]}`;
      break;
    }
  }

  let total: number | null = null;
  const lines: ParsedLine[] = [];
  for (const row of rows) {
    const m = /^(.+?)\s+\$?(\d+\.\d{2})$/.exec(row.text.trim());
    if (!m) continue;
    if (/^total\b/i.test(m[1]!)) {
      total = Number(m[2]);
      continue;
    }
    if (/^(subtotal|iva|cambio|efectivo)/i.test(m[1]!)) continue;
    lines.push({
      raw: row.text,
      description: m[1]!.trim(),
      quantity: 1,
      unitPrice: null,
      total: Number(m[2]),
    });
  }
  return { storeKey: store, storeGuess: null, date, total, lines };
}

/** El artículo debe aparecer completo y en orden dentro del renglón; sin abreviaturas ni errores. */
export function baselineMatch(
  lines: readonly ParsedLine[],
  items: readonly PendingItem[],
): LineMatch[] {
  const result: LineMatch[] = [];
  const taken = new Set<string>();
  lines.forEach((line, lineIndex) => {
    const text = ` ${normalizeName(line.description)} `;
    for (const item of items) {
      const name = normalizeName(item.name);
      if (name !== '' && !taken.has(item.id) && text.includes(` ${name} `)) {
        taken.add(item.id);
        result.push({ lineIndex, itemId: item.id, score: 1 });
        break;
      }
    }
  });
  return result;
}

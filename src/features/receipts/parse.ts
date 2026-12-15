import { detectStore, guessStoreName, type StoreAlias } from './chains';
import type { ParsedLine, ParsedReceipt, Row } from './model';
import { normalizeName } from './text';

/** Importe con dos decimales: 27.50, 1,234.50, $27.50, 27,50 (coma decimal mal leída). */
const AMOUNT = String.raw`-?\$?\s?\d{1,3}(?:,\d{3})*[.,]\d{2}|-?\$?\s?\d+[.,]\d{2}`;
const TRAILING_AMOUNT = new RegExp(String.raw`^(.*?)(${AMOUNT})\s*[A-Za-z*]?\s*$`);
const QTY_TIMES_PRICE = new RegExp(
  String.raw`(\d+(?:[.,]\d{1,3})?)\s*(?:kg|kgs|gr|g|lt|l|pza|pzas|pz)?\s*[x@*]\s*\$?\s*(\d+[.,]\d{2})(?:\s+(${AMOUNT}))?`,
  'i',
);

export function toAmount(text: string): number {
  const clean = text.replace(/[$\s]/g, '');
  const negative = clean.startsWith('-');
  const body = clean.replace('-', '');
  // "1,234.50" → miles con coma; "27,50" → coma decimal.
  const normalized =
    /,\d{2}$/.test(body) && !/\./.test(body) ? body.replace(',', '.') : body.replace(/,/g, '');
  const value = Number.parseFloat(normalized);
  return negative ? -value : value;
}

/** Cifras que el OCR lee como letras, solo dentro de tokens numéricos (O→0, l/I→1). */
function fixDigits(text: string): string {
  return text.replace(/(?<![A-Za-z])[0-9OolI][0-9OolI.,/:-]*[0-9OolI](?![A-Za-z])/g, (token) =>
    /\d/.test(token) ? token.replace(/[Oo]/g, '0').replace(/[lI]/g, '1') : token,
  );
}

/** Filas que nunca son productos. Las palabras de totales solo cuentan al inicio de la fila. */
const NOT_A_PRODUCT_START =
  /^(sub ?total|total|importe|cambio|efectivo|pago|su pago|recibido|ahorro|iva|ieps|redondeo|articulos|no de articulos|num articulos|descuento|dto|desc)\b/;
const NOT_A_PRODUCT_ANYWHERE =
  /\b(visa|mastercard|master card|debito|credito|tarjeta|folio|rfc|factura|puntos|monedero|gracias|iva|ieps|ticket|sucursal|cajero|terminal|autorizacion|aprobacion|vigencia|fecha|hora|telefono|tel)\b/;

function isNotProduct(row: string): boolean {
  const n = normalizeName(row);
  return NOT_A_PRODUCT_START.test(n) || NOT_A_PRODUCT_ANYWHERE.test(n);
}

const MONTHS: Record<string, number> = {
  ene: 1,
  feb: 2,
  mar: 3,
  abr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dic: 12,
};

const pad = (n: number) => String(n).padStart(2, '0');

function validDate(y: number, m: number, d: number, today: string): string | null {
  const year = y < 100 ? 2000 + y : y;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(year, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return null; // 31 de febrero, etc.
  const iso = `${year}-${pad(m)}-${pad(d)}`;
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + 1);
  if (date > limit) return null; // un ticket no puede ser del futuro
  if (year < new Date(`${today}T00:00:00Z`).getUTCFullYear() - 5) return null;
  return iso;
}

/** Primera fecha plausible del ticket, como `YYYY-MM-DD`. Formato mexicano: día/mes/año. */
export function findDate(rows: readonly Row[], today: string): string | null {
  const dmy = /(?<!\d)(\d{1,2})\s?[/\-.]\s?(\d{1,2})\s?[/\-.]\s?(\d{4}|\d{2})(?!\d)/;
  const ymd = /(?<!\d)(\d{4})\s?[/\-.]\s?(\d{1,2})\s?[/\-.]\s?(\d{1,2})(?!\d)/;
  const textual =
    /(?<!\d)(\d{1,2})\s*(?:de\s+)?(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)[a-z]*\.?\s*(?:de\s+|del\s+)?,?\s*(\d{4}|\d{2})(?!\d)/i;
  for (const row of rows) {
    const text = fixDigits(row.text);
    const t = textual.exec(
      normalizeName(text)
        .replace(/(\d)([a-z])/g, '$1 $2')
        .replace(/([a-z])(\d)/g, '$1 $2'),
    );
    if (t) {
      const month = MONTHS[(t[2] ?? '').toLowerCase()];
      const found = month ? validDate(Number(t[3]), month, Number(t[1]), today) : null;
      if (found) return found;
    }
    const a = ymd.exec(text);
    if (a) {
      const found = validDate(Number(a[1]), Number(a[2]), Number(a[3]), today);
      if (found) return found;
    }
    const b = dmy.exec(text);
    if (b) {
      const day = Number(b[1]);
      const month = Number(b[2]);
      const year = Number(b[3]);
      const found = validDate(year, month, day, today) ?? validDate(year, day, month, today);
      if (found) return found;
    }
  }
  return null;
}

/** Total del ticket: la última fila que empieza con TOTAL (no SUBTOTAL ni TOTAL DE ARTÍCULOS). */
export function findTotal(rows: readonly Row[]): number | null {
  let total: number | null = null;
  rows.forEach((row, i) => {
    const n = normalizeName(row.text);
    if (!/^(total|importe total|total a pagar|total venta)\b/.test(n)) return;
    if (/\barticulos\b|\bpiezas\b|\bpzas\b/.test(n)) return;
    const own = TRAILING_AMOUNT.exec(fixDigits(row.text));
    const next = rows[i + 1] ? TRAILING_AMOUNT.exec(fixDigits(rows[i + 1]!.text)) : null;
    const hit = own ?? (next && next[1]!.trim() === '' ? next : null);
    if (hit) {
      const amount = toAmount(hit[2]!);
      if (amount >= 0) total = amount;
    }
  });
  return total;
}

const UNIT_WORDS = /^(kg|kgs|g|gr|grs|ml|l|lt|lts|pza|pzas|pz|pieza|piezas)$/i;

/** Quita código de barras, marcas de impuesto y sobrantes del inicio de la descripción. */
function cleanDescription(text: string): string {
  return text
    .replace(/(?<![A-Za-z])\d{5,}(?![A-Za-z])/g, ' ') // códigos de barras o SKU
    .replace(/^[\s*.\-:]+|[\s*.\-:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const letters = (text: string) => (text.match(/\p{L}/gu) ?? []).length;

type Candidate = { raw: string; left: string; total: number };

/**
 * Interpreta las filas de un ticket. Es deliberadamente conservadora: lo que no entiende se deja
 * fuera y la persona lo agrega en la pantalla de confirmación.
 */
export function parseReceipt(
  rows: readonly Row[],
  options: { today: string; extraStores?: readonly StoreAlias[] },
): ParsedReceipt {
  const lines: ParsedLine[] = [];
  let pending: { raw: string; description: string } | null = null; // descripción sin precio

  const push = (line: ParsedLine) => {
    if (line.total > 0 && letters(line.description) >= 2) lines.push(line);
  };

  for (const row of rows) {
    const text = fixDigits(row.text).trim();
    if (text === '') continue;

    // Fila de cantidad × precio ("2 x 15.50  31.00", "0.350 KG x 89.90 31.47").
    const qp = QTY_TIMES_PRICE.exec(text);
    const rest = qp ? cleanDescription(text.replace(QTY_TIMES_PRICE, ' ')) : '';
    if (qp && letters(rest) < 2 && pending) {
      const quantity = Number.parseFloat(qp[1]!.replace(',', '.'));
      const unitPrice = toAmount(qp[2]!);
      const total = qp[3] ? toAmount(qp[3]) : Math.round(quantity * unitPrice * 100) / 100;
      push({
        raw: `${pending.raw} | ${row.text}`,
        description: pending.description,
        quantity,
        unitPrice,
        total,
      });
      pending = null;
      continue;
    }

    if (isNotProduct(text)) {
      pending = null;
      continue;
    }

    const m = TRAILING_AMOUNT.exec(text);
    if (!m) {
      // Descripción sin precio: puede que el precio venga en la fila siguiente.
      pending = letters(text) >= 3 ? { raw: row.text, description: cleanDescription(text) } : null;
      continue;
    }

    const amount = toAmount(m[2]!);
    const left = m[1]!.trim();
    if (amount <= 0) {
      pending = null; // descuentos y devoluciones no son compras
      continue;
    }
    if (letters(left) < 2) {
      // Solo un importe: se une con la descripción de la fila anterior.
      if (pending) {
        push({
          raw: `${pending.raw} | ${row.text}`,
          description: pending.description,
          quantity: 1,
          unitPrice: null,
          total: amount,
        });
      }
      pending = null;
      continue;
    }

    const candidate: Candidate = { raw: row.text, left, total: amount };
    push(toLine(candidate));
    pending = null;
  }

  return {
    storeKey: detectStore(rows, options.extraStores),
    storeGuess: guessStoreName(rows),
    date: findDate(rows, options.today),
    total: findTotal(rows),
    lines,
  };
}

function toLine({ raw, left, total }: Candidate): ParsedLine {
  let quantity = 1;
  let unitPrice: number | null = null;
  let description = left;

  // Cantidad inicial: "2 LECHE LALA" (entero pequeño seguido de una palabra, no de una unidad).
  const lead = /^(\d{1,2})\s+(?=[A-Za-zÁÉÍÓÚÑ])(\S+)/.exec(description);
  if (lead && !UNIT_WORDS.test(lead[2]!) && Number(lead[1]) > 0) {
    quantity = Number(lead[1]);
    description = description.slice(lead[1]!.length).trim();
  }
  description = cleanDescription(description);
  if (quantity > 1) unitPrice = Math.round((total / quantity) * 100) / 100;
  return { raw, description, quantity, unitPrice, total };
}

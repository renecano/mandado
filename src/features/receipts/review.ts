import { parsePrice } from '@/features/stores/model';
import type { SavedLine } from '@/data/receiptsRepo';

import { AUTO_MATCH, type LineMatch } from './match';
import type { ParsedReceipt } from './model';

/** Un renglón en la pantalla de revisión: lo que la persona puede corregir antes de guardar. */
export type DraftLine = {
  key: string;
  include: boolean;
  description: string;
  /** Lo que escribe la persona; se valida al guardar. */
  priceText: string;
  quantity: number;
  raw: string | null;
  /** Artículo pendiente que cubre (marcado al guardar). */
  itemId: string | null;
  /** Mejor candidato con puntuación media: se ofrece pero no se marca solo. */
  suggestion: { itemId: string; score: number } | null;
};

const money = (n: number) => n.toFixed(2);

export function buildDraft(parsed: ParsedReceipt, matches: readonly LineMatch[]): DraftLine[] {
  const byLine = new Map(matches.map((m) => [m.lineIndex, m]));
  return parsed.lines.map((line, i) => {
    const match = byLine.get(i);
    const auto = match !== undefined && match.score >= AUTO_MATCH;
    return {
      key: `l${i}`,
      include: true,
      description: line.description,
      priceText: money(line.total),
      quantity: line.quantity,
      raw: line.raw,
      itemId: auto ? match.itemId : null,
      suggestion: match && !auto ? { itemId: match.itemId, score: match.score } : null,
    };
  });
}

/** Asigna un artículo a un renglón; si otro renglón lo tenía, se lo quita (uno a uno). */
export function assignItem(
  lines: readonly DraftLine[],
  key: string,
  itemId: string | null,
): DraftLine[] {
  return lines.map((line) => {
    if (line.key === key) return { ...line, itemId, suggestion: null };
    if (itemId !== null && line.itemId === itemId) return { ...line, itemId: null };
    return line;
  });
}

export function addEmptyLine(lines: readonly DraftLine[]): DraftLine[] {
  const next = lines.reduce((max, l) => Math.max(max, Number(l.key.slice(1)) || 0), -1) + 1;
  return [
    ...lines,
    {
      key: `l${next}`,
      include: true,
      description: '',
      priceText: '',
      quantity: 1,
      raw: null,
      itemId: null,
      suggestion: null,
    },
  ];
}

const sumCents = (values: number[]) => values.reduce((s, v) => s + Math.round(v * 100), 0) / 100;

/** Renglones que se guardarían: incluidos, con descripción y con un precio válido mayor que cero. */
export function savedLines(lines: readonly DraftLine[]): SavedLine[] {
  const out: SavedLine[] = [];
  for (const line of lines) {
    if (!line.include) continue;
    const description = line.description.trim();
    const total = parsePrice(line.priceText);
    if (description === '' || total === null || total <= 0) continue;
    out.push({
      raw: line.raw,
      description,
      quantity: line.quantity,
      unitPrice: line.quantity === 1 ? null : Math.round((total / line.quantity) * 100) / 100,
      total,
      itemId: line.itemId,
    });
  }
  return out;
}

/** Renglones incluidos que no se pueden guardar (sin descripción o con precio inválido). */
export function invalidLines(lines: readonly DraftLine[]): string[] {
  return lines
    .filter((l) => l.include)
    .filter((l) => {
      const total = parsePrice(l.priceText);
      return l.description.trim() === '' || total === null || total <= 0;
    })
    .map((l) => l.key);
}

export function linesSum(lines: readonly DraftLine[]): number {
  return sumCents(savedLines(lines).map((l) => l.total));
}

/** ¿La suma de renglones cuadra con el total del ticket? (tolera descuentos y redondeos chicos) */
export function totalMismatch(sum: number, total: number | null): number | null {
  if (total === null) return null;
  const diff = Math.round((total - sum) * 100) / 100;
  return Math.abs(diff) > 1 ? diff : null;
}

/** Fecha del ticket en pantalla: dd/mm/aaaa. */
export function formatDateEs(iso: string): string {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

/** Lee dd/mm/aaaa (o dd-mm-aaaa); null si no es una fecha real o es del futuro (>1 día). */
export function parseDateEs(text: string, today: string): string | null {
  const m = /^\s*(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})\s*$/.exec(text);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) {
    return null;
  }
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + 1);
  if (date > limit || y < 2000) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

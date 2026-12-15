import type { OcrLine, OcrResult } from '../../../modules/ticket-scan/types';
import type { Row } from './model';

/**
 * El OCR devuelve "líneas" que a veces son medio renglón (la descripción por un lado y el precio
 * por otro, como columnas). Esta función junta las que están a la misma altura para reconstruir
 * el renglón completo del ticket, de izquierda a derecha.
 *
 * Si el OCR no trae cajas (frame nulo) se queda con las líneas tal cual.
 */
export function rowsFromOcr(result: Pick<OcrResult, 'blocks' | 'text'>): Row[] {
  const lines: OcrLine[] = result.blocks.flatMap((b) => b.lines);
  const boxed = lines.filter((l) => l.frame !== null && l.text.trim() !== '');
  if (boxed.length === 0) {
    return result.text
      .split(/\r?\n/)
      .map((text, i) => ({ text: text.trim(), top: i, height: 1 }))
      .filter((r) => r.text !== '');
  }

  const items = boxed
    .map((l) => {
      const f = l.frame!;
      return {
        text: l.text.trim(),
        left: f.left,
        top: f.top,
        bottom: f.bottom,
        mid: (f.top + f.bottom) / 2,
        height: Math.max(1, f.bottom - f.top),
      };
    })
    .sort((a, b) => a.mid - b.mid);

  const heights = items.map((i) => i.height).sort((a, b) => a - b);
  const medianHeight = heights[Math.floor(heights.length / 2)] ?? 1;

  const rows: { items: typeof items; mid: number }[] = [];
  for (const item of items) {
    const last = rows[rows.length - 1];
    // Misma fila si el centro cae dentro de media altura típica de renglón.
    if (last && Math.abs(item.mid - last.mid) <= medianHeight * 0.6) {
      last.items.push(item);
      last.mid = last.items.reduce((s, i) => s + i.mid, 0) / last.items.length;
    } else {
      rows.push({ items: [item], mid: item.mid });
    }
  }

  return rows.map((row) => {
    const ordered = [...row.items].sort((a, b) => a.left - b.left);
    return {
      text: ordered.map((i) => i.text).join(' '),
      top: Math.min(...ordered.map((i) => i.top)),
      height: Math.max(...ordered.map((i) => i.height)),
    };
  });
}

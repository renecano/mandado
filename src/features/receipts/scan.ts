import type { OcrResult } from '../../../modules/ticket-scan/types';
import type { StoreAlias } from './chains';
import { matchLines, type LineMatch, type PendingItem } from './match';
import { EMPTY_RECEIPT, type ParsedReceipt, type Row } from './model';
import { parseReceipt } from './parse';
import { rowsFromOcr } from './rows';

export type ScanDeps = {
  /** OCR en el dispositivo (ML Kit). */
  recognize: (uri: string) => Promise<OcrResult>;
  /** Borra la imagen temporal. Se llama SIEMPRE, también si el OCR falla. */
  discard: (uri: string) => Promise<void> | void;
};

export type ScanResult = {
  parsed: ParsedReceipt;
  matches: LineMatch[];
  rows: Row[];
  /** Páginas que sí se pudieron leer. */
  pagesRead: number;
  pagesFailed: number;
};

/**
 * Lee las páginas de un ticket: OCR → filas → interpretación → emparejamiento con lo pendiente.
 * Las imágenes se borran apenas termina el OCR de cada una (privacidad: la foto no se guarda).
 * Un ticket largo puede venir en varias páginas; se leen en orden y se trata como un solo ticket.
 */
export async function readTicket(
  pages: readonly string[],
  deps: ScanDeps,
  options: { today: string; pending: readonly PendingItem[]; extraStores?: readonly StoreAlias[] },
): Promise<ScanResult> {
  const rows: Row[] = [];
  let failed = 0;
  let offset = 0;
  for (const uri of pages) {
    try {
      const result = await deps.recognize(uri);
      const pageRows = rowsFromOcr(result);
      for (const row of pageRows) rows.push({ ...row, top: row.top + offset });
      offset += (result.height || 0) + 1;
    } catch {
      failed++;
    } finally {
      try {
        await deps.discard(uri);
      } catch {
        // Si no se puede borrar un temporal, el sistema lo limpia con el caché; no frena el flujo.
      }
    }
  }
  const parsed =
    rows.length > 0
      ? parseReceipt(rows, { today: options.today, extraStores: options.extraStores })
      : EMPTY_RECEIPT;
  return {
    parsed,
    matches: matchLines(parsed.lines, options.pending),
    rows,
    pagesRead: pages.length - failed,
    pagesFailed: failed,
  };
}

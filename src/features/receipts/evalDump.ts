import type { OcrResult } from '../../../modules/ticket-scan/types';

/**
 * Lo que la pantalla de evaluación comparte desde el teléfono: el texto y las cajas del OCR de
 * cada foto (sin la imagen). `scripts/eval-tickets.ts` lo lee junto con la etiqueta a mano.
 */
export type OcrDump = {
  /** Nombre del archivo original sin extensión: liga la foto con su etiqueta. */
  id: string;
  ocr: Pick<OcrResult, 'text' | 'width' | 'height'> & {
    blocks: {
      text: string;
      frame: null;
      lines: { text: string; frame: unknown; confidence: number }[];
    }[];
  };
};

export function idFromFileName(fileName: string | null | undefined, index: number): string {
  const base = (fileName ?? '').replace(/\.[^.]+$/, '').trim();
  return base !== '' ? base : `ticket-${String(index + 1).padStart(2, '0')}`;
}

/** Recorta lo que el script no usa (elementos palabra por palabra) para que el archivo sea chico. */
export function toDump(id: string, result: OcrResult): OcrDump {
  return {
    id,
    ocr: {
      text: result.text,
      width: result.width,
      height: result.height,
      blocks: result.blocks.map((b) => ({
        text: '',
        frame: null,
        lines: b.lines.map((l) => ({ text: l.text, frame: l.frame, confidence: l.confidence })),
      })),
    },
  };
}

/** Parte la lista en tandas para que cada mensaje de "compartir" quede bien por debajo del límite de Android. */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

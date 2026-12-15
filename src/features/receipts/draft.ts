import type { DraftLine } from './review';

/**
 * Lo que la pantalla de escaneo le entrega a la de revisión. Vive en memoria a propósito: la foto
 * y el texto del ticket nunca se escriben a disco. Si la app se cierra a la mitad, se pierde y se
 * vuelve a escanear.
 */
export type ReceiptDraft = {
  householdId: string;
  /** Clave de la tienda detectada (`slug` del catálogo o id de tienda propia). */
  storeKey: string | null;
  storeGuess: string | null;
  /** `YYYY-MM-DD` */
  date: string | null;
  total: number | null;
  lines: DraftLine[];
};

let current: ReceiptDraft | null = null;

export function setDraft(draft: ReceiptDraft): void {
  current = draft;
}

export function getDraft(): ReceiptDraft | null {
  return current;
}

export function clearDraft(): void {
  current = null;
}

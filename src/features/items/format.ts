import { UNIT_LABELS, type Unit } from './model';

/** 2 → "2", 1.5 → "1.5", 0.250 → "0.25" (punto decimal, como en México). */
export function formatQuantity(q: number): string {
  return String(Number(q.toFixed(3)));
}

export function formatAmount(q: number, unit: Unit): string {
  return `${formatQuantity(q)} ${UNIT_LABELS[unit]}`;
}

/** Interpreta lo que escribe la persona ("1,5" o "1.5"); null si no es una cantidad válida. */
export function parseQuantity(input: string): number | null {
  const n = Number(input.trim().replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0 || n > 9999999) return null;
  return Math.round(n * 1000) / 1000;
}

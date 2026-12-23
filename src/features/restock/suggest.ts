import { forecast, priorFor } from './predict';

/** Un producto con sus días de compra (números de día) y su categoría. */
export type ProductHistory = {
  itemKey: string;
  name: string;
  category: string | null;
  /** Días de compra como número de día (`dayNumber`). */
  days: number[];
  lastStoreName: string | null;
  lastPrice: number | null;
};

export type Dismissal = { itemKey: string; day: number };

export type Suggestion = {
  itemKey: string;
  name: string;
  /** Días que faltan (negativo = ya debería haberse acabado). */
  daysLeft: number;
  /** Rango razonable en días desde hoy. */
  low: number;
  high: number;
  /** Cuántos intervalos reales sostienen la estimación; 0 = solo la categoría. */
  intervals: number;
  lastStoreName: string | null;
  lastPrice: number | null;
};

export const SUGGEST_HORIZON_DAYS = 3;
export const MIN_INTERVAL_DAYS = 2;
/** Pasado este múltiplo del intervalo sin comprar, se asume que el hogar dejó de comprarlo. */
export const STALE_INTERVALS = 1.5;
const DISMISS_WINDOW_DAYS = 60;
const STOP_AFTER_DISMISSALS = 3;
const STOP_DAYS = 60;

export function dayNumber(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.floor(Date.UTC(y!, m! - 1, d!) / 86_400_000);
}

/**
 * Cuánto callar un producto tras descartarlo: la mitad de su intervalo (entre 3 y 14 días), el
 * doble o triple si ya lo descartaste antes en los últimos 60 días, y 60 días si lo descartaste
 * 3 veces sin comprarlo en medio (ya dijiste que no).
 */
export function silencedUntil(
  intervalDays: number,
  lastPurchase: number,
  dismissals: readonly Dismissal[],
  today: number,
): number | null {
  const recent = dismissals
    .filter((d) => d.day > lastPurchase && today - d.day <= DISMISS_WINDOW_DAYS)
    .sort((a, b) => a.day - b.day);
  if (recent.length === 0) return null;
  const last = recent[recent.length - 1]!.day;
  if (recent.length >= STOP_AFTER_DISMISSALS) return last + STOP_DAYS;
  const base = Math.min(14, Math.max(3, Math.round(intervalDays / 2)));
  return last + base * recent.length;
}

/**
 * Qué sugerir hoy. Un producto entra si se espera que se acabe en `horizon` días o menos (o ya
 * pasó el momento, hasta un intervalo y medio: después se asume que dejaron de comprarlo), no está
 * ya pendiente en la lista y no fue descartado hace poco. Lo más urgente primero.
 */
export function suggest(
  products: readonly ProductHistory[],
  options: {
    today: number;
    pendingKeys: ReadonlySet<string>;
    dismissals: readonly Dismissal[];
    horizon?: number;
  },
): Suggestion[] {
  const horizon = options.horizon ?? SUGGEST_HORIZON_DAYS;
  const out: Suggestion[] = [];
  for (const p of products) {
    if (options.pendingKeys.has(p.itemKey)) continue;
    const f = forecast(p.days, priorFor(p.category));
    if (!f || f.intervalDays < MIN_INTERVAL_DAYS) continue;
    const daysLeft = f.nextDay - options.today;
    if (daysLeft > horizon || daysLeft < -STALE_INTERVALS * f.intervalDays) continue;
    const mine = options.dismissals.filter((d) => d.itemKey === p.itemKey);
    const until = silencedUntil(f.intervalDays, f.lastDay, mine, options.today);
    if (until !== null && options.today < until) continue;
    out.push({
      itemKey: p.itemKey,
      name: p.name,
      daysLeft: Math.round(daysLeft),
      low: Math.round(daysLeft - f.spreadDays),
      high: Math.round(daysLeft + f.spreadDays),
      intervals: f.intervals,
      lastStoreName: p.lastStoreName,
      lastPrice: p.lastPrice,
    });
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name));
}

/** "hoy", "mañana", "≈2 días", "desde hace 3 días". */
export function whenText(daysLeft: number): string {
  if (daysLeft < 0) return daysLeft === -1 ? 'desde ayer' : `desde hace ${-daysLeft} días`;
  if (daysLeft === 0) return 'hoy';
  if (daysLeft === 1) return 'mañana';
  return `≈${daysLeft} días`;
}

/**
 * Rango de días que se muestra: nunca empieza antes de hoy («entre -2 y 6 días» no se entiende)
 * y solo se muestra si es lo bastante ancho para decir algo (≥ 2 días).
 */
export function displayRange(low: number, high: number): { low: number; high: number } | null {
  const lo = Math.max(0, low);
  return high - lo >= 2 ? { low: lo, high } : null;
}

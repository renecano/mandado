import { estimate, intervalsOf, median, type Prior, robustSpread } from './predict';
import { STALE_INTERVALS } from './suggest';

/**
 * Backtest de la predicción de recompra con historiales de compras de hogares.
 *
 * Se parte el tiempo en un día de corte: los valores típicos por categoría se aprenden SOLO con lo
 * anterior al corte, y se mide lo que pasa después (con todo el historial hasta cada momento).
 * Así el arranque en frío no ve el futuro.
 */
export type Series = {
  /** Hogar y producto, solo para identificar. */
  key: string;
  category: string;
  /** Días de compra, únicos y ordenados. */
  days: number[];
};

export const METHODS = ['fixed', 'last', 'median', 'shrink'] as const;
export type Method = (typeof METHODS)[number];

export const METHOD_LABELS: Record<Method, string> = {
  fixed: 'Intervalo fijo (mediana global)',
  last: 'Último intervalo',
  median: 'Mediana de intervalos del hogar',
  shrink: 'Mediana + categoría (el método de la app)',
};

export type Priors = { global: Prior; byCategory: Map<string, Prior> };

const MIN_CATEGORY_INTERVALS = 30;

export function learnPriors(train: readonly Series[], cut: number): Priors {
  const all: number[] = [];
  const byCat = new Map<string, number[]>();
  for (const s of train) {
    const intervals = intervalsOf(s.days.filter((d) => d < cut));
    all.push(...intervals);
    const known = byCat.get(s.category) ?? [];
    known.push(...intervals);
    byCat.set(s.category, known);
  }
  const prior = (xs: number[]): Prior => ({
    interval: median(xs),
    spread: Math.max(1, robustSpread(xs)),
  });
  const global = all.length > 0 ? prior(all) : { interval: 14, spread: 7 };
  const byCategory = new Map<string, Prior>();
  for (const [cat, xs] of byCat) {
    if (xs.length >= MIN_CATEGORY_INTERVALS) byCategory.set(cat, prior(xs));
  }
  return { global, byCategory };
}

/** Intervalo predicho por cada método dado el historial de días hasta ahora. */
export function predictInterval(
  method: Method,
  history: readonly number[],
  category: string,
  priors: Priors,
): number {
  const intervals = intervalsOf(history);
  const cat = priors.byCategory.get(category) ?? priors.global;
  switch (method) {
    case 'fixed':
      return priors.global.interval;
    case 'last':
      return intervals.length > 0 ? intervals[intervals.length - 1]! : priors.global.interval;
    case 'median':
      return intervals.length > 0 ? median(intervals) : priors.global.interval;
    case 'shrink':
      return estimate(intervals, cat).intervalDays;
  }
}

export type Bucket = '0' | '1-2' | '3-5' | '6+';
export const BUCKETS: readonly Bucket[] = ['0', '1-2', '3-5', '6+'];
const bucketOf = (intervals: number): Bucket =>
  intervals === 0 ? '0' : intervals <= 2 ? '1-2' : intervals <= 5 ? '3-5' : '6+';

export type MaeResult = Record<Method, { mae: number; medianAe: number; n: number }>;

/**
 * MAE (días) de predecir el intervalo hasta la siguiente compra, en cada compra posterior al corte.
 * `bucket` filtra por cuántos intervalos propios tenía el hogar (0 = solo se compró una vez).
 */
export function maeByBucket(
  series: readonly Series[],
  cut: number,
  priors: Priors,
): Record<Bucket | 'all', MaeResult> {
  const errors = new Map<string, Record<Method, number[]>>();
  const add = (bucket: string, method: Method, e: number) => {
    const rec = errors.get(bucket) ?? { fixed: [], last: [], median: [], shrink: [] };
    rec[method].push(e);
    errors.set(bucket, rec);
  };
  for (const s of series) {
    for (let i = 0; i + 1 < s.days.length; i++) {
      if (s.days[i]! < cut) continue;
      const history = s.days.slice(0, i + 1);
      const actual = s.days[i + 1]! - s.days[i]!;
      const bucket = bucketOf(i);
      for (const m of METHODS) {
        const e = Math.abs(predictInterval(m, history, s.category, priors) - actual);
        add(bucket, m, e);
        add('all', m, e);
      }
    }
  }
  const out = {} as Record<Bucket | 'all', MaeResult>;
  for (const b of [...BUCKETS, 'all'] as const) {
    const rec = errors.get(b) ?? { fixed: [], last: [], median: [], shrink: [] };
    out[b] = Object.fromEntries(
      METHODS.map((m) => [
        m,
        {
          mae: rec[m].length ? rec[m].reduce((x, y) => x + y, 0) / rec[m].length : NaN,
          medianAe: median(rec[m]),
          n: rec[m].length,
        },
      ]),
    ) as MaeResult;
  }
  return out;
}

export type ClassResult = Record<
  Method,
  { precision: number; recall: number; f1: number; tp: number; fp: number; fn: number }
> & { baseRate: number; n: number };

/**
 * "¿Se acaba en los próximos N días?" medido cada `step` días después del corte, para cada
 * producto con al menos `minPurchases` compras hasta ese día. Positivo real = su siguiente compra
 * cae dentro de N días. Como en la app, un producto con mucho atraso ya no se sugiere (con ningún
 * método). Se omiten los momentos cuyo futuro ya no está en los datos.
 */
export function runsOutWithin(
  series: readonly Series[],
  cut: number,
  dataEnd: number,
  horizon: number,
  priors: Priors,
  options: { step?: number; minPurchases?: number } = {},
): ClassResult {
  const step = options.step ?? 7;
  const minPurchases = options.minPurchases ?? 2;
  const counts = Object.fromEntries(METHODS.map((m) => [m, { tp: 0, fp: 0, fn: 0 }])) as Record<
    Method,
    { tp: number; fp: number; fn: number }
  >;
  let positives = 0;
  let n = 0;

  for (const s of series) {
    for (let d = cut; d + horizon <= dataEnd; d += step) {
      let idx = -1;
      for (let i = 0; i < s.days.length && s.days[i]! <= d; i++) idx = i;
      if (idx + 1 < minPurchases) continue;
      const next = s.days[idx + 1];
      const positive = next !== undefined && next <= d + horizon;
      const history = s.days.slice(0, idx + 1);
      n++;
      if (positive) positives++;
      for (const m of METHODS) {
        const interval = predictInterval(m, history, s.category, priors);
        const daysLeft = history[idx]! + interval - d;
        const predicted = daysLeft <= horizon && daysLeft >= -STALE_INTERVALS * interval;
        if (predicted && positive) counts[m].tp++;
        else if (predicted) counts[m].fp++;
        else if (positive) counts[m].fn++;
      }
    }
  }
  const out = { baseRate: n ? positives / n : NaN, n } as ClassResult;
  for (const m of METHODS) {
    const { tp, fp, fn } = counts[m];
    const precision = tp + fp ? tp / (tp + fp) : NaN;
    const recall = tp + fn ? tp / (tp + fn) : NaN;
    out[m] = {
      precision,
      recall,
      f1: precision + recall ? (2 * precision * recall) / (precision + recall) : NaN,
      tp,
      fp,
      fn,
    };
  }
  return out;
}

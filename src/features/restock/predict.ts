/**
 * Cuándo se acaba un producto, a partir de sus compras pasadas.
 *
 * Idea: el intervalo entre compras de un hogar se parece a sí mismo. Con pocas compras se mezcla
 * con un valor típico de la categoría ("arranque en frío"); con más, manda el historial. Todo en
 * días enteros. Funciona sin conexión (son cuentas sobre `purchases`, ya sincronizada).
 */
export type Prior = {
  /** Días típicos entre compras de la categoría. */
  interval: number;
  /** Variación típica (desviación aproximada) en días. */
  spread: number;
};

export type Estimate = {
  intervalDays: number;
  spreadDays: number;
  /** Cuántos intervalos reales hay detrás (0 = solo la categoría). */
  intervals: number;
};

/** Cuánto pesa la categoría frente al historial: con k intervalos propios, mitad y mitad. */
export const PRIOR_WEIGHT = 2;
/** Solo cuentan los intervalos más recientes: los hábitos cambian. */
export const RECENT_INTERVALS = 8;

export function median(values: readonly number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Desviación absoluta mediana escalada (≈ desviación estándar si los datos fueran normales). */
export function robustSpread(values: readonly number[]): number {
  const m = median(values);
  return 1.4826 * median(values.map((v) => Math.abs(v - m)));
}

/** Días entre compras consecutivas (días distintos, ordenados). Compras del mismo día cuentan una. */
export function intervalsOf(days: readonly number[]): number[] {
  const unique = [...new Set(days)].sort((a, b) => a - b);
  const out: number[] = [];
  for (let i = 1; i < unique.length; i++) out.push(unique[i]! - unique[i - 1]!);
  return out;
}

export function estimate(
  intervals: readonly number[],
  prior: Prior,
  k: number = PRIOR_WEIGHT,
): Estimate {
  const recent = intervals.slice(-RECENT_INTERVALS);
  const n = recent.length;
  if (n === 0) return { intervalDays: prior.interval, spreadDays: prior.spread, intervals: 0 };
  const w = n / (n + k);
  const med = median(recent);
  const own = n >= 3 ? Math.max(robustSpread(recent), 0.15 * med, 1) : prior.spread;
  return {
    intervalDays: w * med + (1 - w) * prior.interval,
    spreadDays: w * own + (1 - w) * prior.spread,
    intervals: n,
  };
}

export type Forecast = Estimate & {
  /** Día (número de día) en que se espera la próxima compra. */
  nextDay: number;
  lastDay: number;
};

export function forecast(days: readonly number[], prior: Prior): Forecast | null {
  if (days.length === 0) return null;
  const last = Math.max(...days);
  const est = estimate(intervalsOf(days), prior);
  return { ...est, lastDay: last, nextDay: last + est.intervalDays };
}

/**
 * Valores típicos por categoría (días entre compras de una familia), puestos a mano como punto
 * de partida: NO están medidos con datos mexicanos. Se usan solo hasta que el hogar acumula
 * historial propio, y la evaluación (docs/EVALUACION_PREDICCIONES.md) compara contra no usarlos.
 */
export const CATEGORY_PRIORS: Record<string, Prior> = {
  frutas_verduras: { interval: 6, spread: 3 },
  carnes_pescados: { interval: 8, spread: 4 },
  lacteos_huevo: { interval: 7, spread: 3 },
  panaderia: { interval: 5, spread: 3 },
  despensa: { interval: 21, spread: 10 },
  abarrotes_enlatados: { interval: 30, spread: 14 },
  bebidas: { interval: 10, spread: 5 },
  botanas_dulces: { interval: 14, spread: 7 },
  congelados: { interval: 21, spread: 10 },
  limpieza: { interval: 35, spread: 15 },
  higiene_farmacia: { interval: 40, spread: 18 },
  bebes_mascotas: { interval: 21, spread: 9 },
  otros: { interval: 21, spread: 10 },
};

export function priorFor(category: string | null | undefined): Prior {
  return CATEGORY_PRIORS[category ?? 'otros'] ?? CATEGORY_PRIORS.otros!;
}

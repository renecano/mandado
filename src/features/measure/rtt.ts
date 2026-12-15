/**
 * Medición de ida y vuelta desde el celular, con un solo reloj (el del celular).
 *
 * El celular agrega un artículo "de prueba" y guarda `t0`. Un script en la laptop, miembro del mismo
 * hogar, lo ve llegar y lo palomea, anotando en la nota cuánto tardó en reaccionar (`turnaround_ms`).
 * Cuando el celular ve el artículo palomeado guarda `t1`. La muestra es `t1 - t0` menos ese tiempo de
 * reacción. Incluye DOS recorridos completos de sincronización (celular→laptop y laptop→celular), con
 * `op-sqlite`, Hermes, el WebSocket de React Native y la red real. NO es la latencia de un solo sentido:
 * dividirla entre dos sería una estimación, no una medición.
 */

export const PROBE_PREFIX = 'lat-';

export function probeName(runId: string, index: number): string {
  return `${PROBE_PREFIX}${runId}-${index}`;
}

export function isProbeName(name: string): boolean {
  return name.startsWith(PROBE_PREFIX);
}

export function noteForTurnaround(ms: number): string {
  return `turnaround_ms=${ms.toFixed(1)}`;
}

export function parseTurnaround(note: string | null | undefined): number | null {
  const match = /^turnaround_ms=(\d+(?:\.\d+)?)$/.exec(note ?? '');
  return match?.[1] === undefined ? null : Number(match[1]);
}

export type Sample = {
  index: number;
  /** t1 - t0 en el reloj del celular. */
  roundTripMs: number;
  /** Lo que tardó la laptop en reaccionar (la anotó ella). */
  turnaroundMs: number;
  /** roundTripMs - turnaroundMs: red + sincronización, ida y vuelta. */
  netMs: number;
};

export function makeSample(index: number, roundTripMs: number, note: string | null): Sample | null {
  const turnaroundMs = parseTurnaround(note);
  if (turnaroundMs === null) return null;
  return { index, roundTripMs, turnaroundMs, netMs: Math.max(0, roundTripMs - turnaroundMs) };
}

/** Percentil por rango más cercano (el mismo que usan las mediciones de la laptop). */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))]!;
}

export type Summary = {
  n: number;
  min: number;
  p50: number;
  p95: number;
  max: number;
  mean: number;
};

export function summarize(values: number[]): Summary {
  const n = values.length;
  if (n === 0) return { n, min: NaN, p50: NaN, p95: NaN, max: NaN, mean: NaN };
  return {
    n,
    min: Math.min(...values),
    p50: percentile(values, 50),
    p95: percentile(values, 95),
    max: Math.max(...values),
    mean: values.reduce((a, b) => a + b, 0) / n,
  };
}

export type Report = {
  runId: string;
  network: string;
  startedAt: string;
  requested: number;
  lost: number;
  net: Summary;
  roundTrip: Summary;
  turnaround: Summary;
  samples: Sample[];
  note: string;
};

export function buildReport(input: {
  runId: string;
  network: string;
  startedAt: string;
  requested: number;
  samples: Sample[];
}): Report {
  const { samples } = input;
  return {
    runId: input.runId,
    network: input.network,
    startedAt: input.startedAt,
    requested: input.requested,
    lost: input.requested - samples.length,
    net: summarize(samples.map((s) => s.netMs)),
    roundTrip: summarize(samples.map((s) => s.roundTripMs)),
    turnaround: summarize(samples.map((s) => s.turnaroundMs)),
    samples,
    note: 'Ida y vuelta (celular→laptop→celular) con el reloj del celular; no es latencia de un solo sentido.',
  };
}

export type RunDeps = {
  count: number;
  intervalMs: number;
  runId: string;
  /** Agrega el artículo de prueba `index`; devuelve su id. */
  add: (index: number, name: string) => Promise<string>;
  /** Espera a que el artículo aparezca palomeado; devuelve su nota, o null si no llegó a tiempo. */
  waitBought: (id: string) => Promise<{ note: string | null } | null>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  onProgress?: (done: number, total: number) => void;
  shouldStop?: () => boolean;
};

/** Corre las muestras una por una; las que no llegan (o sin nota de la laptop) se cuentan como perdidas. */
export async function runMeasurement(deps: RunDeps): Promise<{ samples: Sample[]; ids: string[] }> {
  const samples: Sample[] = [];
  const ids: string[] = [];
  for (let i = 1; i <= deps.count; i++) {
    if (deps.shouldStop?.()) break;
    const t0 = deps.now();
    const id = await deps.add(i, probeName(deps.runId, i));
    ids.push(id);
    const result = await deps.waitBought(id);
    const t1 = deps.now();
    if (result) {
      const sample = makeSample(i, t1 - t0, result.note);
      if (sample) samples.push(sample);
    }
    deps.onProgress?.(i, deps.count);
    if (i < deps.count) await deps.sleep(deps.intervalMs);
  }
  return { samples, ids };
}

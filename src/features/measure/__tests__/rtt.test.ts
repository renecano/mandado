import {
  buildReport,
  isProbeName,
  makeSample,
  noteForTurnaround,
  parseTurnaround,
  percentile,
  probeName,
  runMeasurement,
  summarize,
} from '../rtt';

describe('nota de la laptop', () => {
  it('ida y vuelta de la nota', () => {
    expect(parseTurnaround(noteForTurnaround(12.34))).toBeCloseTo(12.3, 1);
  });
  it.each([null, undefined, '', 'hola', 'turnaround_ms=', 'turnaround_ms=-3', 'x turnaround_ms=3'])(
    'rechaza %j',
    (note) => {
      expect(parseTurnaround(note)).toBeNull();
    },
  );
});

describe('muestras y estadística', () => {
  it('resta lo que tardó la laptop y nunca da negativo', () => {
    expect(makeSample(1, 900, 'turnaround_ms=40.0')?.netMs).toBe(860);
    expect(makeSample(1, 10, 'turnaround_ms=40.0')?.netMs).toBe(0);
  });
  it('sin nota de la laptop no hay muestra (no se inventa)', () => {
    expect(makeSample(1, 900, null)).toBeNull();
  });
  it('percentil por rango más cercano', () => {
    const v = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(v, 50)).toBe(50);
    expect(percentile(v, 95)).toBe(95);
    expect(percentile([5], 95)).toBe(5);
    expect(percentile([], 50)).toBeNaN();
  });
  it('resumen', () => {
    expect(summarize([1, 2, 3, 4])).toEqual({ n: 4, min: 1, p50: 2, p95: 4, max: 4, mean: 2.5 });
    expect(summarize([]).n).toBe(0);
  });
  it('reporte cuenta las perdidas', () => {
    const s = makeSample(1, 1000, 'turnaround_ms=20.0')!;
    const r = buildReport({
      runId: 'r',
      network: 'wifi',
      startedAt: 'x',
      requested: 3,
      samples: [s],
    });
    expect(r.lost).toBe(2);
    expect(r.net.p50).toBe(980);
    expect(r.note).toMatch(/no es latencia de un solo sentido/);
  });
  it('los nombres de prueba se reconocen', () => {
    expect(isProbeName(probeName('abc', 7))).toBe(true);
    expect(isProbeName('Leche')).toBe(false);
  });
});

describe('runMeasurement', () => {
  const base = { runId: 'r1', intervalMs: 1200, sleep: jest.fn(async () => undefined) };

  it('mide cada muestra con el reloj inyectado y espera el intervalo entre ellas', async () => {
    let clock = 0;
    const waits: number[] = [];
    const out = await runMeasurement({
      ...base,
      count: 3,
      sleep: async (ms) => void waits.push(ms),
      now: () => clock,
      add: async (i) => {
        clock += 1; // el alta tarda 1 ms
        return `id${i}`;
      },
      waitBought: async () => {
        clock += 800;
        return { note: 'turnaround_ms=30.0' };
      },
    });
    expect(out.samples.map((s) => s.roundTripMs)).toEqual([801, 801, 801]);
    expect(out.samples.map((s) => s.netMs)).toEqual([771, 771, 771]);
    expect(out.ids).toEqual(['id1', 'id2', 'id3']);
    expect(waits).toEqual([1200, 1200]);
  });

  it('una muestra que no llega o sin nota se pierde sin romper las demás', async () => {
    const results = [
      { note: 'turnaround_ms=1.0' },
      null,
      { note: 'sin nota' },
      { note: 'turnaround_ms=2.0' },
    ];
    let n = 0;
    const out = await runMeasurement({
      ...base,
      count: 4,
      now: () => 0,
      add: async (i) => `id${i}`,
      waitBought: async () => results[n++] ?? null,
    });
    expect(out.samples.map((s) => s.index)).toEqual([1, 4]);
    expect(out.ids).toHaveLength(4);
  });

  it('se puede detener', async () => {
    let calls = 0;
    const out = await runMeasurement({
      ...base,
      count: 10,
      now: () => 0,
      add: async (i) => `id${i}`,
      waitBought: async () => ({ note: 'turnaround_ms=1.0' }),
      shouldStop: () => calls++ >= 2,
    });
    expect(out.ids).toHaveLength(2);
  });

  it('informa el avance', async () => {
    const progress: number[] = [];
    await runMeasurement({
      ...base,
      count: 2,
      now: () => 0,
      add: async (i) => `id${i}`,
      waitBought: async () => ({ note: 'turnaround_ms=1.0' }),
      onProgress: (done) => progress.push(done),
    });
    expect(progress).toEqual([1, 2]);
  });
});

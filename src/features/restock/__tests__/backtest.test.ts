import {
  BUCKETS,
  learnPriors,
  maeByBucket,
  predictInterval,
  runsOutWithin,
  type Series,
} from '../backtest';
import { buildSeries, parseProducts, splitCsvLine } from '../dunnhumby';

/**
 * Series INVENTADAS (generadas con una semilla fija) solo para comprobar que las métricas y los
 * métodos se comportan como deben. No dicen nada del mundo real: eso lo mide el backtest con el
 * dataset público (docs/EVALUACION_PREDICCIONES.md).
 */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function household(
  random: () => number,
  category: string,
  base: number,
  jitter: number,
  n = 14,
  start = 0,
): Series {
  const days: number[] = [];
  let d = start + Math.floor(random() * base);
  for (let i = 0; i < n; i++) {
    days.push(d);
    d += Math.max(1, Math.round(base + (random() - 0.5) * 2 * jitter));
  }
  return { key: `${category}-${days[0]}`, category, days: [...new Set(days)] };
}

const CUT = 100;

function world() {
  const random = rng(42);
  const series: Series[] = [];
  for (let i = 0; i < 60; i++) series.push(household(random, 'LECHE', 7, 2));
  for (let i = 0; i < 60; i++) series.push(household(random, 'LIMPIEZA', 35, 8, 8));
  // Productos nuevos para el hogar: su primera compra cae después del corte (arranque en frío).
  for (let i = 0; i < 40; i++) series.push(household(random, 'LECHE', 7, 2, 6, CUT + 5));
  for (let i = 0; i < 40; i++) series.push(household(random, 'LIMPIEZA', 35, 8, 4, CUT + 5));
  return series;
}

describe('learnPriors', () => {
  it('aprende solo de lo anterior al corte', () => {
    const series: Series[] = [{ key: 'a', category: 'X', days: [0, 10, 20, 30, 1000, 1001] }];
    const p = learnPriors(series, 100);
    expect(p.global.interval).toBe(10);
  });
  it('categorías con pocos datos usan la global', () => {
    const p = learnPriors([{ key: 'a', category: 'RARA', days: [0, 5, 10] }], 100);
    expect(p.byCategory.has('RARA')).toBe(false);
  });
});

describe('predictInterval', () => {
  const priors = {
    global: { interval: 14, spread: 5 },
    byCategory: new Map([['X', { interval: 7, spread: 3 }]]),
  };
  it('cada método con su regla', () => {
    const history = [0, 10, 14, 30]; // intervalos 10, 4, 16
    expect(predictInterval('fixed', history, 'X', priors)).toBe(14);
    expect(predictInterval('last', history, 'X', priors)).toBe(16);
    expect(predictInterval('median', history, 'X', priors)).toBe(10);
    const shrink = predictInterval('shrink', history, 'X', priors);
    expect(shrink).toBeGreaterThan(7);
    expect(shrink).toBeLessThan(10);
  });
  it('sin historial: fijo, último y mediana caen en el global; el método de la app usa la categoría', () => {
    expect(predictInterval('last', [5], 'X', priors)).toBe(14);
    expect(predictInterval('median', [5], 'X', priors)).toBe(14);
    expect(predictInterval('shrink', [5], 'X', priors)).toBe(7);
    expect(predictInterval('shrink', [5], 'DESCONOCIDA', priors)).toBe(14);
  });
});

describe('maeByBucket', () => {
  const series = world();
  const priors = learnPriors(series, CUT);
  const mae = maeByBucket(series, CUT, priors);

  it('hay datos en cada tramo y los conteos son iguales para todos los métodos', () => {
    for (const b of BUCKETS) {
      expect(mae[b].fixed.n).toBeGreaterThan(0);
      expect(mae[b].shrink.n).toBe(mae[b].fixed.n);
    }
    expect(mae.all.fixed.n).toBe(BUCKETS.reduce((n, b) => n + mae[b].fixed.n, 0));
  });
  it('con hábitos propios, usar el historial supera al intervalo fijo', () => {
    expect(mae.all.median.mae).toBeLessThan(mae.all.fixed.mae);
    expect(mae.all.shrink.mae).toBeLessThan(mae.all.fixed.mae);
  });
  it('en frío (una sola compra) la categoría supera al valor global', () => {
    expect(mae['0'].shrink.mae).toBeLessThan(mae['0'].fixed.mae);
  });
  it('compras antes del corte no se evalúan', () => {
    const none = maeByBucket([{ key: 'a', category: 'X', days: [0, 5, 10] }], CUT, priors);
    expect(none.all.fixed.n).toBe(0);
    expect(none.all.fixed.mae).toBeNaN();
  });
});

describe('runsOutWithin', () => {
  const series = world();
  const priors = learnPriors(series, CUT);
  const end = Math.max(...series.map((s) => s.days[s.days.length - 1]!));
  const r = runsOutWithin(series, CUT, end, 7, priors);

  it('precisión, exhaustividad y tasa base son proporciones coherentes', () => {
    expect(r.n).toBeGreaterThan(0);
    expect(r.baseRate).toBeGreaterThan(0);
    expect(r.baseRate).toBeLessThan(1);
    for (const m of ['fixed', 'last', 'median', 'shrink'] as const) {
      expect(r[m].precision).toBeGreaterThanOrEqual(0);
      expect(r[m].precision).toBeLessThanOrEqual(1);
      expect(r[m].tp + r[m].fn).toBe(Math.round(r.baseRate * r.n));
    }
  });
  it('el historial del hogar supera a la regla fija en F1', () => {
    expect(r.median.f1).toBeGreaterThan(r.fixed.f1);
  });
  it('no usa momentos cuyo futuro no está en los datos', () => {
    const early = runsOutWithin(series, CUT, CUT + 3, 7, priors);
    expect(early.n).toBe(0);
  });
});

describe('lector de dunnhumby', () => {
  it('separa comillas y comas', () => {
    expect(splitCsvLine('1,"A, B",C"D')).toEqual(['1', 'A, B', 'CD']);
    expect(splitCsvLine('1,"di ""x""",3')).toEqual(['1', 'di "x"', '3']);
  });

  const products = parseProducts([
    'PRODUCT_ID,MANUFACTURER,DEPARTMENT,BRAND,COMMODITY_DESC,SUB_COMMODITY_DESC,CURR_SIZE_OF_PRODUCT',
    '1,10,GROCERY,Private,FLUID MILK PRODUCTS,MILK,1 GAL',
    '2,11,GROCERY,National,FLUID MILK PRODUCTS,MILK,HALF GAL',
    '3,12,COUPON,Private,COUPON/MISC ITEMS,X,',
  ]);
  const tx = [
    'household_key,BASKET_ID,DAY,PRODUCT_ID,QUANTITY,SALES_VALUE,STORE_ID,RETAIL_DISC,TRANS_TIME,WEEK_NO,COUPON_DISC,COUPON_MATCH_DISC',
    '7,100,5,1,1,2.5,1,0,1200,1,0,0',
    '7,100,5,2,1,2.0,1,0,1200,1,0,0', // misma commodity, mismo día
    '7,101,12,1,1,2.5,1,0,1200,2,0,0',
    '7,102,13,1,-1,-2.5,1,0,1200,2,0,0', // devolución
    '7,103,20,3,1,1,1,0,1200,3,0,0', // cupón
    '8,104,6,1,1,2.5,1,0,1200,1,0,0',
  ];
  it('arma una serie por hogar y commodity, sin devoluciones ni cupones, con días únicos', () => {
    const { series, dataEnd } = buildSeries(tx, products);
    const h7 = series.find((s) => s.key === '7|FLUID MILK PRODUCTS')!;
    expect(h7.days).toEqual([5, 12]);
    expect(h7.category).toBe('GROCERY');
    expect(series).toHaveLength(2);
    expect(dataEnd).toBe(12);
  });
});

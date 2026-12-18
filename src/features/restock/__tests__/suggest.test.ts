import {
  dayNumber,
  displayRange,
  type ProductHistory,
  silencedUntil,
  suggest,
  whenText,
} from '../suggest';

const TODAY = dayNumber('2026-12-15');
const product = (over: Partial<ProductHistory> = {}): ProductHistory => ({
  itemKey: 'leche',
  name: 'Leche',
  category: 'lacteos_huevo',
  days: [TODAY - 21, TODAY - 14, TODAY - 7 - 5], // cada ~7 días; última hace 12 días
  lastStoreName: 'Costco',
  lastPrice: 27.5,
  ...over,
});
const run = (products: ProductHistory[], extra: Partial<Parameters<typeof suggest>[1]> = {}) =>
  suggest(products, { today: TODAY, pendingKeys: new Set(), dismissals: [], ...extra });

describe('suggest', () => {
  it('sugiere lo que ya tocaba y dice tienda y precio de la última vez', () => {
    const [s] = run([product()]);
    expect(s).toMatchObject({ itemKey: 'leche', lastStoreName: 'Costco', lastPrice: 27.5 });
    expect(s!.daysLeft).toBeLessThanOrEqual(0);
  });

  it('no sugiere lo que aún tiene para rato', () => {
    expect(run([product({ days: [TODAY - 14, TODAY - 7, TODAY - 1] })])).toEqual([]);
  });

  it('sugiere lo que se acaba en los próximos 3 días', () => {
    const [s] = run([product({ days: [TODAY - 18, TODAY - 11, TODAY - 4] })]);
    expect(s?.daysLeft).toBe(3);
  });

  it('no sugiere lo que ya está pendiente en la lista', () => {
    expect(run([product()], { pendingKeys: new Set(['leche']) })).toEqual([]);
  });

  it('deja de sugerir lo que se dejó de comprar hace mucho (más de 1.5 intervalos vencido)', () => {
    expect(run([product({ days: [TODAY - 100, TODAY - 93, TODAY - 86] })])).toEqual([]);
  });

  it('con una sola compra usa la categoría', () => {
    const [s] = run([product({ days: [TODAY - 8] })]);
    expect(s?.intervals).toBe(0);
  });

  it('ordena de más urgente a menos', () => {
    const a = product({ itemKey: 'a', name: 'A', days: [TODAY - 25, TODAY - 15, TODAY - 5] }); // en ~5 → fuera de horizonte
    const b = product({ itemKey: 'b', name: 'B', days: [TODAY - 20, TODAY - 13, TODAY - 6] }); // en ~1
    const c = product({ itemKey: 'c', name: 'C' });
    expect(run([a, b, c]).map((s) => s.itemKey)).toEqual(['c', 'b']);
  });
});

describe('descartes', () => {
  const base = product();
  it('un descarte reciente calla el producto', () => {
    expect(run([base], { dismissals: [{ itemKey: 'leche', day: TODAY - 1 }] })).toEqual([]);
  });
  it('pasado el enfriamiento vuelve a aparecer', () => {
    expect(run([base], { dismissals: [{ itemKey: 'leche', day: TODAY - 6 }] })).toHaveLength(1);
  });
  it('un descarte de otro producto no afecta', () => {
    expect(run([base], { dismissals: [{ itemKey: 'pan', day: TODAY }] })).toHaveLength(1);
  });
  it('un descarte anterior a la última compra ya no cuenta', () => {
    const p = product({ days: [TODAY - 14, TODAY - 7, TODAY - 6] });
    expect(silencedUntil(7, TODAY - 6, [{ itemKey: 'leche', day: TODAY - 8 }], TODAY)).toBeNull();
    void p;
  });
  it('descartar varias veces calla cada vez más', () => {
    const one = silencedUntil(7, 0, [{ itemKey: 'x', day: 10 }], 11)!;
    const two = silencedUntil(
      7,
      0,
      [
        { itemKey: 'x', day: 10 },
        { itemKey: 'x', day: 12 },
      ],
      13,
    )!;
    expect(one - 10).toBe(4);
    expect(two - 12).toBe(8);
  });
  it('tres descartes seguidos sin comprar: 60 días de silencio', () => {
    const ds = [10, 14, 20].map((day) => ({ itemKey: 'x', day }));
    expect(silencedUntil(7, 0, ds, 21)).toBe(80);
  });
  it('el enfriamiento se acota entre 3 y 14 días', () => {
    expect(silencedUntil(2, 0, [{ itemKey: 'x', day: 10 }], 10)).toBe(13);
    expect(silencedUntil(90, 0, [{ itemKey: 'x', day: 10 }], 10)).toBe(24);
  });
});

describe('whenText', () => {
  it.each([
    [-3, 'desde hace 3 días'],
    [-1, 'desde ayer'],
    [0, 'hoy'],
    [1, 'mañana'],
    [2, '≈2 días'],
  ])('%i → %s', (n, text) => expect(whenText(n)).toBe(text));
});

describe('displayRange', () => {
  it('nunca empieza antes de hoy', () => {
    expect(displayRange(-2, 6)).toEqual({ low: 0, high: 6 });
  });
  it('deja el rango tal cual cuando ya es válido', () => {
    expect(displayRange(2, 9)).toEqual({ low: 2, high: 9 });
  });
  it('no muestra rangos de menos de 2 días ni ya vencidos', () => {
    expect(displayRange(3, 4)).toBeNull();
    expect(displayRange(-5, 1)).toBeNull();
  });
});

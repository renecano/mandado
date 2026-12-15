import { estimate, forecast, intervalsOf, median, priorFor, robustSpread } from '../predict';

const PRIOR = { interval: 7, spread: 3 };

describe('utilidades', () => {
  it('mediana', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNaN();
  });
  it('dispersión robusta ignora un valor atípico', () => {
    expect(robustSpread([7, 7, 7, 7, 60])).toBe(0);
    expect(robustSpread([5, 7, 9, 6, 8])).toBeGreaterThan(0);
  });
  it('intervalos: ordena, quita duplicados y compras del mismo día', () => {
    expect(intervalsOf([10, 3, 3, 17])).toEqual([7, 7]);
    expect(intervalsOf([5])).toEqual([]);
    expect(intervalsOf([])).toEqual([]);
  });
});

describe('estimate', () => {
  it('sin historial usa la categoría', () => {
    expect(estimate([], PRIOR)).toEqual({ intervalDays: 7, spreadDays: 3, intervals: 0 });
  });
  it('con un intervalo mezcla historial y categoría a partes iguales según k', () => {
    const e = estimate([13], PRIOR); // w = 1/3
    expect(e.intervalDays).toBeCloseTo((1 / 3) * 13 + (2 / 3) * 7);
    expect(e.spreadDays).toBe(3); // un solo intervalo no dice nada de variación
  });
  it('con mucho historial manda el historial', () => {
    const e = estimate(Array(8).fill(14), PRIOR); // w = 0.8
    expect(e.intervalDays).toBeCloseTo(0.8 * 14 + 0.2 * 7);
    expect(e.intervals).toBe(8);
  });
  it('un viaje largo (valor atípico) casi no mueve la mediana', () => {
    const e = estimate([7, 7, 7, 7, 7, 60], PRIOR);
    expect(e.intervalDays).toBeLessThan(8);
  });
  it('solo cuentan los intervalos recientes', () => {
    const old = Array(20).fill(30);
    const recent = Array(8).fill(7);
    expect(estimate([...old, ...recent], PRIOR).intervalDays).toBeCloseTo(7);
  });
  it('la incertidumbre baja cuando el hábito es regular y sube cuando no', () => {
    const regular = estimate([7, 7, 7, 7, 7, 7], PRIOR).spreadDays;
    const irregular = estimate([3, 14, 5, 20, 4, 11], PRIOR).spreadDays;
    expect(regular).toBeLessThan(irregular);
  });
});

describe('forecast', () => {
  it('la próxima compra es la última más el intervalo', () => {
    const f = forecast([0, 7, 14, 21], PRIOR)!;
    expect(f.lastDay).toBe(21);
    expect(f.nextDay).toBeCloseTo(28);
  });
  it('sin compras no hay pronóstico', () => {
    expect(forecast([], PRIOR)).toBeNull();
  });
  it('una sola compra: arranque en frío con la categoría', () => {
    const f = forecast([100], priorFor('lacteos_huevo'))!;
    expect(f.intervals).toBe(0);
    expect(f.nextDay).toBe(107);
  });
});

describe('priorFor', () => {
  it('categoría desconocida o nula cae en "otros"', () => {
    expect(priorFor(null)).toEqual(priorFor('otros'));
    expect(priorFor('inventada')).toEqual(priorFor('otros'));
  });
  it('perecederos se repiten antes que limpieza', () => {
    expect(priorFor('lacteos_huevo').interval).toBeLessThan(priorFor('limpieza').interval);
  });
});

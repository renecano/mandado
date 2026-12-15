import {
  estimateTotal,
  findStoreByName,
  formatMxn,
  isStalePrice,
  itemStoreId,
  localDate,
  normalizeStoreName,
  parsePrice,
  priceAge,
  type Store,
} from '../model';

describe('itemStoreId', () => {
  const item = '9f2c4b1e-5a77-4d1c-8e35-0b6a1d2c3e4f';
  const store = '0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d';

  it('es determinista y tiene forma de uuid', () => {
    expect(itemStoreId(item, store)).toBe(itemStoreId(item, store));
    expect(itemStoreId(item, store)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it('cambia si cambia el artículo o la tienda', () => {
    const other = '9f2c4b1e-5a77-4d1c-8e35-0b6a1d2c3e50';
    expect(itemStoreId(other, store)).not.toBe(itemStoreId(item, store));
    expect(itemStoreId(item, other)).not.toBe(itemStoreId(item, store));
  });

  it('no depende de mayúsculas', () => {
    expect(itemStoreId(item.toUpperCase(), store)).toBe(itemStoreId(item, store));
  });

  it('rechaza ids que no son uuid', () => {
    expect(() => itemStoreId('abc', store)).toThrow();
  });
});

describe('parsePrice', () => {
  it.each([
    ['38.5', 38.5],
    ['38,50', 38.5],
    ['$38.50', 38.5],
    ['1234', 1234],
    ['1,234.50', 1234.5],
    ['1,234', 1234],
    ['  $ 12 ', 12],
    ['0', 0],
    ['0.99', 0.99],
  ])('lee %s', (text, expected) => {
    expect(parsePrice(text)).toBe(expected);
  });

  it.each(['', '   ', 'abc', '-5', '12.345', '1.2.3', '$', '1e3', '9999999'])(
    'rechaza %j',
    (text) => {
      expect(parsePrice(text)).toBeNull();
    },
  );
});

describe('formatMxn', () => {
  it('da formato de pesos con miles', () => {
    expect(formatMxn(38.5)).toBe('$38.50');
    expect(formatMxn(1234567.8)).toBe('$1,234,567.80');
    expect(formatMxn(0)).toBe('$0.00');
  });
});

describe('priceAge', () => {
  const today = '2026-12-15';
  it.each([
    ['2026-12-15', 'hoy'],
    ['2026-12-14', 'ayer'],
    ['2026-12-10', 'hace 5 días'],
    ['2026-11-24', 'hace 3 semanas'],
    ['2026-08-01', 'hace 4 meses'],
    ['2025-01-01', 'hace más de un año'],
    ['2026-12-20', 'hoy'],
  ])('%s → %s', (date, label) => {
    expect(priceAge(date, today)).toBe(label);
  });

  it('marca como desactualizado un precio de más de 90 días', () => {
    expect(isStalePrice('2026-09-16', today)).toBe(false); // exactamente 90 días
    expect(isStalePrice('2026-09-15', today)).toBe(true); // 91 días
  });
});

describe('localDate', () => {
  it('usa el día local, no el UTC', () => {
    expect(localDate(new Date(2026, 11, 5, 23, 59))).toBe('2026-12-05');
    expect(localDate(new Date(2026, 0, 1, 0, 0))).toBe('2026-01-01');
  });
});

describe('estimateTotal', () => {
  it('suma cantidad × precio y cuenta los renglones sin precio aparte', () => {
    expect(
      estimateTotal([
        { quantity: 2, price: 38.5 },
        { quantity: 1.5, price: 20 },
        { quantity: 3, price: null },
      ]),
    ).toEqual({ total: 107, priced: 2, unpriced: 1 });
  });

  it('no acumula error de punto flotante', () => {
    const lines = Array.from({ length: 10 }, () => ({ quantity: 1, price: 0.1 }));
    expect(estimateTotal(lines).total).toBe(1);
  });

  it('sin renglones el total es 0', () => {
    expect(estimateTotal([])).toEqual({ total: 0, priced: 0, unpriced: 0 });
  });
});

describe('nombres de tienda', () => {
  const store = (name: string, deleted_at: string | null = null): Store => ({
    id: name,
    household_id: null,
    slug: null,
    name,
    kind: 'supermercado',
    deleted_at,
  });

  it('normaliza acentos, espacios y mayúsculas', () => {
    expect(normalizeStoreName('  Bodega   AURRERÁ ')).toBe('bodega aurrera');
  });

  it('encuentra una tienda existente sin importar acentos ni mayúsculas', () => {
    const stores = [store('Bodega Aurrerá'), store('Costco')];
    expect(findStoreByName(stores, 'bodega aurrera')?.name).toBe('Bodega Aurrerá');
    expect(findStoreByName(stores, 'Soriana')).toBeUndefined();
  });

  it('ignora las tiendas borradas', () => {
    expect(findStoreByName([store('Costco', '2026-01-01')], 'costco')).toBeUndefined();
  });
});

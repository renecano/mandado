import { findDuplicate, normalizeName, sameProduct } from '../duplicates';

describe('normalizeName', () => {
  it('quita acentos, mayúsculas y signos', () => {
    expect(normalizeName('  Limón,  VERDE ')).toBe('limon verde');
    expect(normalizeName('Piña')).toBe('piña'.normalize('NFD').replace(/[̀-ͯ]/g, ''));
  });
});

describe('sameProduct', () => {
  it.each([
    ['Leche', 'leche', true],
    ['Leche', ' LECHE ', true],
    ['Limón', 'limon', true],
    ['Jitomate', 'jitomates', true],
    ['Limón', 'limones', true],
    ['Leche entera', 'leche', false],
    ['Leche', 'Lechuga', false],
    ['Huevo', 'huevos', true],
    ['Pan', 'Papa', false],
    ['', '', false],
  ])('%p vs %p → %p', (a, b, expected) => {
    expect(sameProduct(a, b)).toBe(expected);
  });
});

describe('findDuplicate', () => {
  const base = { deleted_at: null, status: 'pending' as const };
  const items = [
    { ...base, name: 'Leche' },
    { ...base, name: 'Huevo', status: 'bought' as const },
    { ...base, name: 'Pan', deleted_at: '2026-01-01T00:00:00Z' },
  ];

  it('encuentra pendientes', () => {
    expect(findDuplicate('leche', items)?.name).toBe('Leche');
  });
  it('ignora comprados y borrados', () => {
    expect(findDuplicate('huevo', items)).toBeUndefined();
    expect(findDuplicate('pan', items)).toBeUndefined();
  });
});

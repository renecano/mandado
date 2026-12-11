import { normalizeName } from '@/data/duplicates';

import { CATALOG } from '../catalog';
import { buildSections } from '../grouping';
import { CATEGORIES, isCategory, isUnit, type Item } from '../model';
import { findCatalogEntry, searchCatalog } from '../search';

describe('catálogo semilla', () => {
  it('tiene ~200 productos (200–260)', () => {
    expect(CATALOG.length).toBeGreaterThanOrEqual(200);
    expect(CATALOG.length).toBeLessThanOrEqual(260);
  });

  it('todas las entradas usan categorías y unidades válidas', () => {
    for (const e of CATALOG) {
      expect(isCategory(e.category)).toBe(true);
      expect(isUnit(e.unit)).toBe(true);
    }
  });

  it('no hay nombres repetidos (normalizados)', () => {
    const keys = CATALOG.map((e) => normalizeName(e.name));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('cada categoría tiene al menos un producto', () => {
    for (const c of CATEGORIES) expect(CATALOG.some((e) => e.category === c)).toBe(true);
  });
});

describe('searchCatalog', () => {
  it('encuentra por prefijo sin acentos ni mayúsculas', () => {
    expect(searchCatalog('lech').map((e) => e.name)).toEqual(
      expect.arrayContaining(['Leche entera', 'Lechuga']),
    );
    expect(searchCatalog('PIÑ').map((e) => e.name)).toContain('Piña');
    expect(searchCatalog('pina').map((e) => e.name)).toContain('Piña');
  });

  it('prioriza prefijo sobre coincidencia interna', () => {
    const names = searchCatalog('queso', 20).map((e) => e.name);
    expect(names.every((n) => normalizeName(n).includes('queso'))).toBe(true);
    expect(names[0]).toMatch(/^Queso/);
  });

  it('devuelve vacío con consulta vacía y respeta el límite', () => {
    expect(searchCatalog('   ')).toEqual([]);
    expect(searchCatalog('a', 3).length).toBeLessThanOrEqual(3);
  });

  it('da categoría y unidad por defecto', () => {
    expect(findCatalogEntry('aguacate')).toMatchObject({ category: 'frutas_verduras', unit: 'kg' });
    expect(findCatalogEntry('no existe')).toBeUndefined();
  });
});

describe('buildSections', () => {
  const make = (over: Partial<Item>): Item => ({
    id: Math.random().toString(),
    list_id: 'l',
    household_id: 'h',
    name: 'x',
    quantity: 1,
    unit: 'pieza',
    category: 'otros',
    note: null,
    status: 'pending',
    added_by: 'u',
    bought_by: null,
    bought_at: null,
    created_at: '',
    updated_at: '',
    deleted_at: null,
    ...over,
  });

  it('agrupa por categoría en el orden del súper, comprados al final, sin borrados', () => {
    const sections = buildSections([
      make({ name: 'Sal', category: 'despensa' }),
      make({ name: 'Aguacate', category: 'frutas_verduras' }),
      make({ name: 'Arroz', category: 'despensa' }),
      make({ name: 'Leche', category: 'lacteos_huevo', status: 'bought', bought_at: '2026-01-02' }),
      make({ name: 'Pan', category: 'panaderia', status: 'bought', bought_at: '2026-01-03' }),
      make({ name: 'Borrado', category: 'bebidas', deleted_at: '2026-01-01' }),
    ]);
    expect(sections.map((s) => s.key)).toEqual(['frutas_verduras', 'despensa', 'bought']);
    expect(sections[1]!.items.map((i) => i.name)).toEqual(['Arroz', 'Sal']);
    expect(sections[2]!.items.map((i) => i.name)).toEqual(['Pan', 'Leche']);
  });

  it('lista vacía → sin secciones', () => {
    expect(buildSections([])).toEqual([]);
  });
});

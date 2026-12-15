import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { editDistance, normalizeName, similarity } from '../text';

describe('normalizeName (misma regla que public.item_key)', () => {
  // Estos casos están repetidos en supabase/tests/013_receipts_purchases.test.sql.
  it.each([
    ['  Plátano  MACHO!! ', 'platano macho'],
    ['Piña 1.5kg', 'pina 1 5kg'],
    ['ÁÉÍÓÚÜ', 'aeiouu'],
    ['***', ''],
    ['Leche entera', 'leche entera'],
  ])('%j → %j', (input, expected) => {
    expect(normalizeName(input)).toBe(expected);
  });

  it('los casos de TypeScript y de pgTAP no se desincronizan', () => {
    const sql = readFileSync(
      join(__dirname, '../../../../supabase/tests/013_receipts_purchases.test.sql'),
      'utf8',
    );
    for (const [input, expected] of [
      ['  Plátano  MACHO!! ', 'platano macho'],
      ['Piña 1.5kg', 'pina 1 5kg'],
      ['ÁÉÍÓÚÜ', 'aeiouu'],
    ] as const) {
      expect(sql).toContain(`item_key('${input}'), '${expected}'`);
    }
  });
});

describe('editDistance / similarity', () => {
  it('distancias conocidas', () => {
    expect(editDistance('', '')).toBe(0);
    expect(editDistance('abc', '')).toBe(3);
    expect(editDistance('kitten', 'sitting')).toBe(3);
    expect(editDistance('leche', 'leche')).toBe(0);
  });
  it('similitud entre 0 y 1', () => {
    expect(similarity('leche', 'leche')).toBe(1);
    expect(similarity('', '')).toBe(1);
    expect(similarity('abc', 'xyz')).toBe(0);
    expect(similarity('leche', 'leshe')).toBeCloseTo(0.8);
  });
});

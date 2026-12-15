import { baselineMatch, baselineParse } from '../baseline';
import { AUTO_MATCH, matchLines, matchScore, SUGGEST_MATCH, tokens, tokenScore } from '../match';
import type { ParsedLine } from '../model';
import { parseReceipt } from '../parse';
import { rows, WALMART } from '../__fixtures__/tickets';

const line = (description: string, total = 10): ParsedLine => ({
  raw: description,
  description,
  quantity: 1,
  unitPrice: null,
  total,
});

describe('tokens', () => {
  it('quita medidas, artículos y números sueltos', () => {
    expect(tokens('Leche Lala entera 1L')).toEqual(['leche', 'lala', 'entera']);
    expect(tokens('Papel higiénico 12 rollos 400g')).toEqual(['papel', 'higienico', 'rollos']);
    expect(tokens('Aceite de oliva')).toEqual(['aceite', 'oliva']);
  });
});

describe('tokenScore', () => {
  it('iguales, plurales, truncadas, abreviadas y con error de OCR', () => {
    expect(tokenScore('leche', 'leche')).toBe(1);
    expect(tokenScore('huevo', 'huevos')).toBeGreaterThanOrEqual(0.9);
    expect(tokenScore('detergente', 'deterg')).toBeGreaterThanOrEqual(0.8);
    expect(tokenScore('leche', 'lch')).toBeGreaterThanOrEqual(0.6);
    expect(tokenScore('queso', 'qso')).toBeGreaterThanOrEqual(0.6);
    expect(tokenScore('jamon', 'jam0n')).toBeGreaterThanOrEqual(0.7);
  });
  it('palabras distintas no se parecen', () => {
    expect(tokenScore('pan', 'pantene')).toBe(0);
    expect(tokenScore('leche', 'lechuga')).toBe(0);
    expect(tokenScore('arroz', 'aceite')).toBe(0);
  });
});

describe('matchScore', () => {
  it('el artículo debe estar completo en el renglón', () => {
    expect(matchScore('Leche entera', 'LECHE LALA ENTERA 1L')).toBeGreaterThanOrEqual(AUTO_MATCH);
    expect(matchScore('Leche entera', 'LECHE DESLACTOSADA')).toBeLessThan(SUGGEST_MATCH);
    expect(matchScore('Leche', 'LECHE LALA ENTERA 1L')).toBeGreaterThanOrEqual(AUTO_MATCH);
  });
  it('productos distintos con letras parecidas no se emparejan', () => {
    expect(matchScore('Pan', 'PANTENE SHAMPOO 400ML')).toBeLessThan(SUGGEST_MATCH);
    expect(matchScore('Arroz', 'ACEITE 1-2-3')).toBe(0);
  });
  it('vacío no truena', () => {
    expect(matchScore('', 'LECHE')).toBe(0);
    expect(matchScore('Leche', '1L')).toBe(0);
  });
});

describe('matchLines', () => {
  const items = [
    { id: 'leche', name: 'Leche' },
    { id: 'huevo', name: 'Huevo' },
    { id: 'platano', name: 'Plátano' },
    { id: 'jabon', name: 'Jabón' },
  ];
  it('empareja el ticket de ejemplo con lo pendiente', () => {
    const parsed = parseReceipt(WALMART, { today: '2026-12-15' });
    const m = matchLines(parsed.lines, items);
    expect(m.map((x) => [parsed.lines[x.lineIndex]!.description, x.itemId])).toEqual(
      expect.arrayContaining([
        ['LECHE LALA ENTERA 1L', 'leche'],
        ['HUEVO SAN JUAN 18 PZ', 'huevo'],
        ['PLATANO', 'platano'],
      ]),
    );
    expect(m.find((x) => x.itemId === 'jabon')).toBeUndefined();
  });

  it('uno a uno: dos renglones no marcan el mismo artículo', () => {
    const m = matchLines(
      [line('LECHE LALA'), line('LECHE ALPURA')],
      [{ id: 'leche', name: 'Leche' }],
    );
    expect(m).toHaveLength(1);
  });

  it('un renglón ya usado no se vuelve a emparejar con otro artículo', () => {
    const m = matchLines(
      [line('LECHE ENTERA')],
      [
        { id: 'a', name: 'Leche' },
        { id: 'b', name: 'Leche entera' },
      ],
    );
    expect(m).toEqual([expect.objectContaining({ itemId: 'b' })]);
  });

  it('sin artículos o sin renglones no hay emparejamientos', () => {
    expect(matchLines([], items)).toEqual([]);
    expect(matchLines([line('LECHE')], [])).toEqual([]);
  });
});

describe('línea base', () => {
  it('lee lo que está bien impreso…', () => {
    const p = baselineParse(rows('COSTCO', 'FECHA 14/12/2026', 'LECHE 27.50', 'TOTAL 27.50'));
    expect(p).toMatchObject({ storeKey: 'costco', date: '2026-12-14', total: 27.5 });
    expect(p.lines.map((l) => l.description)).toEqual(['LECHE']);
  });
  it('…y falla donde el lector real no: ceros por o, coma decimal, importe en otra fila', () => {
    const p = baselineParse(rows('COSTC0', 'LECHE 27,50', 'PAN', '45.00'));
    expect(p.storeKey).toBeNull();
    expect(p.lines).toHaveLength(0);
  });
  it('emparejamiento exacto: no entiende abreviaturas', () => {
    const items = [{ id: 'leche', name: 'Leche' }];
    expect(baselineMatch([line('LECHE LALA')], items)).toHaveLength(1);
    expect(baselineMatch([line('LCH LALA')], items)).toHaveLength(0);
    expect(baselineMatch([line('LECHES')], items)).toHaveLength(0);
  });
});

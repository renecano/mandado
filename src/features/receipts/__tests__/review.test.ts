import type { LineMatch } from '../match';
import type { ParsedReceipt } from '../model';
import {
  addEmptyLine,
  assignItem,
  buildDraft,
  formatDateEs,
  invalidLines,
  linesSum,
  parseDateEs,
  savedLines,
  totalMismatch,
} from '../review';

const parsed: ParsedReceipt = {
  storeKey: 'costco',
  storeGuess: 'COSTCO',
  date: '2026-12-14',
  total: 79.5,
  lines: [
    { raw: 'LECHE 27.50', description: 'LECHE LALA', quantity: 1, unitPrice: null, total: 27.5 },
    { raw: '2 BOLSAS 52.00', description: 'BOLSAS', quantity: 2, unitPrice: 26, total: 52 },
    { raw: 'PAN 10.00', description: 'PAN BIMBO', quantity: 1, unitPrice: null, total: 10 },
  ],
};
const matches: LineMatch[] = [
  { lineIndex: 0, itemId: 'leche', score: 0.9 },
  { lineIndex: 2, itemId: 'pan', score: 0.55 },
];

describe('buildDraft', () => {
  const draft = buildDraft(parsed, matches);

  it('marca solo los emparejamientos con buena puntuación y ofrece los dudosos', () => {
    expect(draft[0]).toMatchObject({
      itemId: 'leche',
      suggestion: null,
      include: true,
      priceText: '27.50',
    });
    expect(draft[2]).toMatchObject({ itemId: null, suggestion: { itemId: 'pan', score: 0.55 } });
    expect(draft[1]).toMatchObject({ itemId: null, suggestion: null });
  });
});

describe('assignItem', () => {
  const draft = buildDraft(parsed, matches);
  it('un artículo solo puede estar en un renglón', () => {
    const next = assignItem(draft, 'l1', 'leche');
    expect(next.find((l) => l.key === 'l1')?.itemId).toBe('leche');
    expect(next.find((l) => l.key === 'l0')?.itemId).toBeNull();
  });
  it('quitar el artículo lo deja libre', () => {
    expect(assignItem(draft, 'l0', null)[0]?.itemId).toBeNull();
  });
  it('asignar borra la sugerencia', () => {
    expect(assignItem(draft, 'l2', 'pan')[2]).toMatchObject({ itemId: 'pan', suggestion: null });
  });
});

describe('guardado', () => {
  it('guarda lo incluido con precio válido y calcula el unitario', () => {
    const lines = buildDraft(parsed, matches);
    const saved = savedLines(lines);
    expect(saved.map((l) => [l.description, l.total, l.quantity, l.unitPrice, l.itemId])).toEqual([
      ['LECHE LALA', 27.5, 1, null, 'leche'],
      ['BOLSAS', 52, 2, 26, null],
      ['PAN BIMBO', 10, 1, null, null],
    ]);
    expect(linesSum(lines)).toBe(89.5);
  });

  it('un renglón excluido no se guarda ni suma', () => {
    const lines = buildDraft(parsed, matches).map((l) =>
      l.key === 'l1' ? { ...l, include: false } : l,
    );
    expect(savedLines(lines)).toHaveLength(2);
    expect(linesSum(lines)).toBe(37.5);
  });

  it('el precio corregido a mano manda; acepta coma y signo de pesos', () => {
    const lines = buildDraft(parsed, matches).map((l) =>
      l.key === 'l0' ? { ...l, priceText: 'abc' } : l,
    );
    expect(invalidLines(lines)).toEqual(['l0']);
    const ok = buildDraft(parsed, matches).map((l) =>
      l.key === 'l0' ? { ...l, priceText: '28,5' } : l,
    );
    expect(savedLines(ok)[0]?.total).toBe(28.5);
    const peso = buildDraft(parsed, matches).map((l) =>
      l.key === 'l0' ? { ...l, priceText: '$1,027.50' } : l,
    );
    expect(savedLines(peso)[0]?.total).toBe(1027.5);
  });

  it('precio vacío, cero o descripción vacía son inválidos solo si el renglón está incluido', () => {
    let lines = addEmptyLine(buildDraft(parsed, matches));
    expect(invalidLines(lines)).toEqual(['l3']);
    lines = lines.map((l) => (l.key === 'l3' ? { ...l, include: false } : l));
    expect(invalidLines(lines)).toEqual([]);
    lines = lines.map((l) =>
      l.key === 'l3' ? { ...l, include: true, description: 'X', priceText: '0' } : l,
    );
    expect(invalidLines(lines)).toEqual(['l3']);
  });

  it('agregar renglones genera llaves nuevas', () => {
    const lines = addEmptyLine(addEmptyLine([]));
    expect(lines.map((l) => l.key)).toEqual(['l0', 'l1']);
  });

  it('suma en centavos sin errores de punto flotante', () => {
    const lines = buildDraft(
      {
        ...parsed,
        lines: [0.1, 0.2].map((total) => ({
          raw: '',
          description: 'AB',
          quantity: 1,
          unitPrice: null,
          total,
        })),
      },
      [],
    );
    expect(linesSum(lines)).toBe(0.3);
  });
});

describe('totalMismatch', () => {
  it('avisa cuando la suma no cuadra con el total', () => {
    expect(totalMismatch(89.5, 79.5)).toBe(-10);
    expect(totalMismatch(70, 79.5)).toBe(9.5);
  });
  it('tolera redondeos de hasta un peso', () => {
    expect(totalMismatch(79, 79.5)).toBeNull();
    expect(totalMismatch(80.5, 79.5)).toBeNull();
  });
  it('sin total no hay nada que comparar', () => {
    expect(totalMismatch(50, null)).toBeNull();
  });
});

describe('fechas en pantalla', () => {
  it('formatea dd/mm/aaaa', () => {
    expect(formatDateEs('2026-12-05')).toBe('05/12/2026');
  });
  it.each([
    ['05/12/2026', '2026-12-05'],
    ['5-12-2026', '2026-12-05'],
    [' 31.12.2025 ', '2025-12-31'],
  ])('lee %s', (text, iso) => expect(parseDateEs(text, '2026-12-15')).toBe(iso));
  it.each(['31/02/2026', '15/13/2026', '2026-12-05', 'ayer', '', '16/12/2030', '01/01/1999'])(
    'rechaza %j',
    (text) => expect(parseDateEs(text, '2026-12-15')).toBeNull(),
  );
  it('acepta hoy y mañana (zona horaria) pero no pasado mañana', () => {
    expect(parseDateEs('15/12/2026', '2026-12-15')).toBe('2026-12-15');
    expect(parseDateEs('16/12/2026', '2026-12-15')).toBe('2026-12-16');
    expect(parseDateEs('17/12/2026', '2026-12-15')).toBeNull();
  });
});

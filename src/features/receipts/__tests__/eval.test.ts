import {
  alignLines,
  descriptionSimilarity,
  evaluate,
  metrics,
  scoreTicket,
  type TicketLabel,
} from '../eval';
import type { ParsedLine, ParsedReceipt } from '../model';

const line = (description: string, total: number): ParsedLine => ({
  raw: description,
  description,
  quantity: 1,
  unitPrice: null,
  total,
});

const receipt = (over: Partial<ParsedReceipt>): ParsedReceipt => ({
  storeKey: null,
  storeGuess: null,
  date: null,
  total: null,
  lines: [],
  ...over,
});

const label: TicketLabel = {
  id: 't1',
  chain: 'costco',
  date: '2026-12-14',
  total: 100,
  pending: ['Leche', 'Huevo'],
  lines: [
    { description: 'LECHE LALA 1L', total: 27.5, item: 'Leche' },
    { description: 'HUEVO 18 PZ', total: 52, item: 'Huevo' },
    { description: 'BOLSA', total: 20.5, item: null },
  ],
};

describe('alineación de renglones', () => {
  it('descripciones parecidas se alinean uno a uno', () => {
    const pairs = alignLines([line('LECHE LALA', 27.5), line('HUEV0 18 PZ', 52)], label.lines);
    expect(pairs.map((p) => [p.predicted, p.labeled])).toEqual(
      expect.arrayContaining([
        [0, 0],
        [1, 1],
      ]),
    );
  });
  it('un renglón no se alinea con dos', () => {
    expect(
      alignLines(
        [line('LECHE', 1)],
        [label.lines[0]!, { description: 'LECHE LALA', total: 1, item: null }],
      ),
    ).toHaveLength(1);
  });
  it('descripciones distintas no se alinean', () => {
    expect(descriptionSimilarity('JABON ZOTE', 'LECHE LALA')).toBeLessThan(0.6);
  });
});

describe('scoreTicket', () => {
  it('lector perfecto', () => {
    const c = scoreTicket(label, {
      receipt: receipt({
        storeKey: 'costco',
        date: '2026-12-14',
        total: 100,
        lines: label.lines.map((l) => line(l.description, l.total)),
      }),
      matches: [
        { lineIndex: 0, itemId: 'leche', score: 1 },
        { lineIndex: 1, itemId: 'huevo', score: 1 },
      ],
    });
    expect(metrics(c)).toMatchObject({
      storeDetected: 1,
      date: 1,
      total: 1,
      linePrecision: 1,
      lineRecall: 1,
      meanAbsPriceError: 0,
      matchRecall: 1,
      matchPrecision: 1,
    });
  });

  it('tienda equivocada cuenta aparte de no detectada', () => {
    const wrong = scoreTicket(label, { receipt: receipt({ storeKey: 'soriana' }), matches: [] });
    const none = scoreTicket(label, { receipt: receipt({ storeKey: null }), matches: [] });
    expect([wrong.storeWrong, wrong.storeCorrect]).toEqual([1, 0]);
    expect([none.storeWrong, none.storeCorrect]).toEqual([0, 0]);
  });

  it('un precio mal leído baja la precisión pero se mide su error', () => {
    const c = scoreTicket(label, {
      receipt: receipt({ lines: [line('LECHE LALA 1L', 21.5), line('HUEVO 18 PZ', 52)] }),
      matches: [],
    });
    expect(c.alignedLines).toBe(2);
    expect(c.correctLines).toBe(1);
    expect(c.absPriceError).toBeCloseTo(6);
    expect(metrics(c).linePrecision).toBe(0.5);
    expect(metrics(c).lineRecall).toBeCloseTo(1 / 3);
  });

  it('un emparejamiento con el artículo equivocado no cuenta como correcto', () => {
    const c = scoreTicket(label, {
      receipt: receipt({ lines: [line('LECHE LALA 1L', 27.5)] }),
      matches: [{ lineIndex: 0, itemId: 'huevo', score: 0.9 }],
    });
    expect([c.matchPredicted, c.matchCorrect]).toEqual([1, 0]);
  });

  it('sin renglones predichos no hay división entre cero', () => {
    const m = metrics(scoreTicket(label, { receipt: receipt({}), matches: [] }));
    expect(m.linePrecision).toBeNull();
    expect(m.lineRecall).toBe(0);
    expect(m.matchPrecision).toBeNull();
  });

  it('ticket sin total etiquetado y sin total leído cuenta como acierto', () => {
    const c = scoreTicket(
      { ...label, total: null },
      { receipt: receipt({ storeKey: 'costco', date: '2026-12-14' }), matches: [] },
    );
    expect(c.totalCorrect).toBe(1);
  });
});

describe('evaluate', () => {
  it('agrupa por cadena y suma el total', () => {
    const tickets: TicketLabel[] = [
      label,
      { ...label, id: 't2', chain: 'oxxo' },
      { ...label, id: 't3', chain: null },
    ];
    const result = evaluate(tickets, (t) => ({
      receipt: receipt({ storeKey: t.chain, date: t.date }),
      matches: [],
    }));
    expect(Object.keys(result.byChain).sort()).toEqual(['costco', 'otra', 'oxxo']);
    expect(result.overall.tickets).toBe(3);
    expect(result.overall.storeDetected).toBe(1);
    expect(result.byChain.costco?.tickets).toBe(1);
  });
});

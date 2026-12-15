import type { OcrLine, OcrResult } from '../../../../modules/ticket-scan/types';
import { readTicket } from '../scan';

const line = (text: string, top: number, left = 10): OcrLine => ({
  text,
  frame: { left, top, right: left + 200, bottom: top + 20 },
  confidence: 0.9,
  angle: 0,
  elements: [],
});
const page = (...lines: OcrLine[]): OcrResult => ({
  text: lines.map((l) => l.text).join('\n'),
  width: 400,
  height: 600,
  blocks: [{ text: '', frame: null, lines }],
});

const PAGE1 = page(
  line('SORIANA HIPER', 10),
  line('FECHA 14/12/2026', 40),
  line('LECHE LALA 1L', 80),
  line('27.50', 80, 300),
);
const PAGE2 = page(
  line('HUEVO SAN JUAN', 20),
  line('52.00', 20, 300),
  line('TOTAL', 60),
  line('79.50', 60, 300),
);

const pending = [
  { id: 'leche', name: 'Leche' },
  { id: 'huevo', name: 'Huevo' },
];

function deps(results: Record<string, OcrResult | Error>) {
  const discarded: string[] = [];
  return {
    discarded,
    deps: {
      recognize: async (uri: string) => {
        const r = results[uri];
        if (!r) throw new Error('sin resultado');
        if (r instanceof Error) throw r;
        return r;
      },
      discard: async (uri: string) => void discarded.push(uri),
    },
  };
}

describe('readTicket', () => {
  it('lee, interpreta y empareja', async () => {
    const d = deps({ 'file:///p1.jpg': PAGE1, 'file:///p2.jpg': PAGE2 });
    const r = await readTicket(['file:///p1.jpg', 'file:///p2.jpg'], d.deps, {
      today: '2026-12-15',
      pending,
    });
    expect(r.parsed).toMatchObject({ storeKey: 'soriana', date: '2026-12-14', total: 79.5 });
    expect(r.parsed.lines.map((l) => l.total)).toEqual([27.5, 52]);
    expect(r.matches.map((m) => m.itemId).sort()).toEqual(['huevo', 'leche']);
    expect([r.pagesRead, r.pagesFailed]).toEqual([2, 0]);
  });

  it('borra todas las imágenes temporales, también las que fallan', async () => {
    const d = deps({ 'file:///p1.jpg': PAGE1, 'file:///p2.jpg': new Error('ocr') });
    const r = await readTicket(['file:///p1.jpg', 'file:///p2.jpg'], d.deps, {
      today: '2026-12-15',
      pending,
    });
    expect(d.discarded).toEqual(['file:///p1.jpg', 'file:///p2.jpg']);
    expect([r.pagesRead, r.pagesFailed]).toEqual([1, 1]);
    expect(r.parsed.lines).toHaveLength(1);
  });

  it('si no se puede borrar una imagen, igual termina', async () => {
    const r = await readTicket(
      ['file:///p1.jpg'],
      {
        recognize: async () => PAGE1,
        discard: async () => {
          throw new Error('permiso');
        },
      },
      { today: '2026-12-15', pending },
    );
    expect(r.parsed.lines).toHaveLength(1);
  });

  it('un ticket sin texto legible devuelve un borrador vacío, no truena', async () => {
    const d = deps({ 'file:///x.jpg': page() });
    const r = await readTicket(['file:///x.jpg'], d.deps, { today: '2026-12-15', pending });
    expect(r.parsed).toMatchObject({ storeKey: null, date: null, lines: [] });
    expect(r.matches).toEqual([]);
  });

  it('sin páginas no llama al OCR', async () => {
    const recognize = jest.fn();
    const r = await readTicket(
      [],
      { recognize, discard: jest.fn() },
      { today: '2026-12-15', pending },
    );
    expect(recognize).not.toHaveBeenCalled();
    expect(r.parsed.lines).toEqual([]);
  });
});

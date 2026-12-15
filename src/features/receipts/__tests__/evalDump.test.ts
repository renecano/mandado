import type { OcrResult } from '../../../../modules/ticket-scan/types';
import { chunk, idFromFileName, toDump } from '../evalDump';

describe('evalDump', () => {
  it('el id sale del nombre de archivo sin extensión', () => {
    expect(idFromFileName('IMG_20261214_183200.jpg', 0)).toBe('IMG_20261214_183200');
    expect(idFromFileName('foto.final.png', 0)).toBe('foto.final');
  });
  it('sin nombre usa un consecutivo', () => {
    expect(idFromFileName(null, 2)).toBe('ticket-03');
    expect(idFromFileName('', 0)).toBe('ticket-01');
  });

  it('quita los elementos palabra por palabra y conserva líneas y cajas', () => {
    const result: OcrResult = {
      text: 'LECHE 27.50',
      width: 100,
      height: 200,
      blocks: [
        {
          text: 'LECHE 27.50',
          frame: { left: 0, top: 0, right: 1, bottom: 1 },
          lines: [
            {
              text: 'LECHE 27.50',
              frame: { left: 0, top: 0, right: 90, bottom: 20 },
              confidence: 0.9,
              angle: 0,
              elements: [{ text: 'LECHE', frame: null, confidence: 0.9 }],
            },
          ],
        },
      ],
    };
    const dump = toDump('t1', result);
    expect(dump.id).toBe('t1');
    expect(dump.ocr.blocks[0]?.lines[0]).toEqual({
      text: 'LECHE 27.50',
      frame: { left: 0, top: 0, right: 90, bottom: 20 },
      confidence: 0.9,
    });
    expect(JSON.stringify(dump)).not.toContain('elements');
  });

  it('chunk parte en tandas y tolera listas vacías', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 3)).toEqual([]);
  });
});

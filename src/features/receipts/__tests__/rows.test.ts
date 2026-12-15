import type { OcrLine } from '../../../../modules/ticket-scan/types';
import { rowsFromOcr } from '../rows';

const line = (
  text: string,
  left: number,
  top: number,
  right = left + 100,
  bottom = top + 20,
): OcrLine => ({
  text,
  frame: { left, top, right, bottom },
  confidence: 0.9,
  angle: 0,
  elements: [],
});

const ocr = (...lines: OcrLine[]) => ({
  text: lines.map((l) => l.text).join('\n'),
  blocks: [{ text: '', frame: null, lines }],
});

describe('rowsFromOcr', () => {
  it('junta la descripción y el precio que el OCR leyó como líneas separadas', () => {
    const rows = rowsFromOcr(
      ocr(
        line('LECHE LALA 1L', 10, 100),
        line('27.50', 300, 102),
        line('PAN BIMBO', 10, 130),
        line('45.00', 300, 129),
      ),
    );
    expect(rows.map((r) => r.text)).toEqual(['LECHE LALA 1L 27.50', 'PAN BIMBO 45.00']);
  });

  it('ordena de arriba a abajo y de izquierda a derecha aunque el OCR entregue otro orden', () => {
    const rows = rowsFromOcr(
      ocr(line('45.00', 300, 130), line('PAN', 10, 130), line('COSTCO', 10, 10)),
    );
    expect(rows.map((r) => r.text)).toEqual(['COSTCO', 'PAN 45.00']);
  });

  it('dos renglones seguidos no se mezclan', () => {
    const rows = rowsFromOcr(ocr(line('A', 10, 100), line('B', 10, 125), line('C', 10, 150)));
    expect(rows).toHaveLength(3);
  });

  it('tolera un ticket ligeramente inclinado', () => {
    const rows = rowsFromOcr(
      ocr(
        line('ARROZ', 10, 100),
        line('21.00', 300, 108),
        line('FRIJOL', 10, 130),
        line('30.00', 300, 139),
      ),
    );
    expect(rows.map((r) => r.text)).toEqual(['ARROZ 21.00', 'FRIJOL 30.00']);
  });

  it('sin cajas usa las líneas de texto tal cual', () => {
    const rows = rowsFromOcr({
      text: 'COSTCO\n\nLECHE 27.50\n',
      blocks: [
        {
          text: '',
          frame: null,
          lines: [{ text: 'COSTCO', frame: null, confidence: 1, angle: 0, elements: [] }],
        },
      ],
    });
    expect(rows.map((r) => r.text)).toEqual(['COSTCO', 'LECHE 27.50']);
  });

  it('vacío no truena', () => {
    expect(rowsFromOcr({ text: '', blocks: [] })).toEqual([]);
  });
});

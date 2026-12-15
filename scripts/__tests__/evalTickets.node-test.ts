import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

/**
 * Humo del script de evaluación con un ticket INVENTADO: comprueba que corre de punta a punta
 * y que arma las dos tablas. No es la evaluación del lector (esa usa fotos reales).
 */
describe('scripts/eval-tickets.ts', () => {
  let dir: string;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'mandado-eval-'));
    const line = (text: string, top: number, left = 10) => ({
      text,
      frame: { left, top, right: left + 200, bottom: top + 20 },
      confidence: 0.9,
      angle: 0,
      elements: [],
    });
    const lines = [
      line('COSTCO WHOLESALE', 10),
      line('FECHA 14/12/2026', 40),
      line('LECHE LALA 1L', 80),
      line('27.50', 80, 300),
      line('TOTAL', 120),
      line('27.50', 120, 300),
    ];
    writeFileSync(
      join(dir, 't1.ocr.json'),
      JSON.stringify({
        id: 't1',
        ocr: {
          text: lines.map((l) => l.text).join('\n'),
          width: 400,
          height: 200,
          blocks: [{ text: '', frame: null, lines }],
        },
      }),
    );
    writeFileSync(
      join(dir, 't1.label.json'),
      JSON.stringify({
        id: 't1',
        chain: 'costco',
        date: '2026-12-14',
        total: 27.5,
        pending: ['Leche'],
        lines: [{ description: 'LECHE LALA 1L', total: 27.5, item: 'Leche' }],
      }),
    );
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  it('con --holdout separa ajuste y medición', () => {
    const out = execFileSync(
      process.execPath,
      ['--import', 'tsx', 'scripts/eval-tickets.ts', '--dir', dir, '--holdout', '1'],
      { encoding: 'utf8' },
    );
    assert.match(out, /## Ajuste/);
    assert.match(out, /## Medición/);
  });

  it('lee OCR y etiquetas y compara el lector con la línea base', () => {
    const out = execFileSync(
      process.execPath,
      ['--import', 'tsx', 'scripts/eval-tickets.ts', '--dir', dir],
      { encoding: 'utf8' },
    );
    assert.match(out, /Tickets: 1\./);
    assert.match(out, /\| Lector \(filas/);
    assert.match(out, /\| Línea base \(regex/);
    // El lector une las columnas de la fila y acierta; la línea base, que lee línea por línea, no.
    const reader = out.split('\n').find((l) => l.startsWith('| Lector (filas'))!;
    assert.match(reader, /100\.0 %/);
    const base = out.split('\n').find((l) => l.startsWith('| Línea base (regex'))!;
    assert.match(base, /\| – \|/);
  });
});

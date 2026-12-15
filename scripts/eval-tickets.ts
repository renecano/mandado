/**
 * Evalúa el lector de tickets contra fotos reales etiquetadas a mano.
 *
 *   npm run eval:tickets                       # lee eval/tickets/
 *   npm run eval:tickets -- --out docs/x.md    # además escribe el resumen (solo agregados)
 *
 * Por cada ticket <id> hacen falta dos archivos en eval/tickets/ (no se versionan: son compras
 * reales de una familia):
 *   <id>.ocr.json    lo que devolvió el OCR del teléfono (pantalla "Evaluación de OCR" de la app)
 *   <id>.label.json  la verdad: { id, chain, date, total, lines: [{ description, total, item }], pending }
 *
 * Compara el lector con LÍNEA BASE (regex sobre las líneas de texto, sin corrección ni
 * emparejamiento difuso). Ver docs/EVALUACION_TICKETS.md.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { OcrResult } from '../modules/ticket-scan/types';
import { baselineMatch, baselineParse } from '../src/features/receipts/baseline';
import {
  evaluate,
  type Metrics,
  type Predictor,
  type TicketLabel,
} from '../src/features/receipts/eval';
import { matchLines } from '../src/features/receipts/match';
import { parseReceipt } from '../src/features/receipts/parse';
import { rowsFromOcr } from '../src/features/receipts/rows';

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const dir = flag('--dir') ?? 'eval/tickets';
const out = flag('--out');
// --holdout N: los primeros N tickets de cada cadena sirven para ajustar el lector y se reportan
// aparte; el resto (que nadie miró para ajustar) es lo que cuenta como medición honesta.
const holdout = Number(flag('--holdout') ?? 0);

if (!existsSync(dir)) {
  console.error(`No existe ${dir}. Ver docs/EVALUACION_TICKETS.md para armar el set.`);
  process.exit(1);
}

const ids = readdirSync(dir)
  .filter((f) => f.endsWith('.label.json'))
  .map((f) => f.replace('.label.json', ''))
  .sort();

const labels: TicketLabel[] = [];
const ocrs = new Map<string, OcrResult>();
for (const id of ids) {
  const ocrPath = join(dir, `${id}.ocr.json`);
  if (!existsSync(ocrPath)) {
    console.warn(`Sin OCR para ${id}: se omite.`);
    continue;
  }
  labels.push(JSON.parse(readFileSync(join(dir, `${id}.label.json`), 'utf8')) as TicketLabel);
  const dump = JSON.parse(readFileSync(ocrPath, 'utf8')) as { ocr?: OcrResult } & OcrResult;
  ocrs.set(id, dump.ocr ?? dump);
}
if (labels.length === 0) {
  console.error('No hay tickets con OCR y etiqueta.');
  process.exit(1);
}

const today = new Date().toISOString().slice(0, 10);
const ocrOf = (t: TicketLabel) => ocrs.get(t.id)!;

const reader: Predictor = (t, pending) => {
  const receipt = parseReceipt(rowsFromOcr(ocrOf(t)), { today });
  return { receipt, matches: matchLines(receipt.lines, pending) };
};

const baseline: Predictor = (t, pending) => {
  // Línea base: cada línea de texto del OCR es una fila; sin unir columnas.
  const rows = ocrOf(t)
    .text.split(/\r?\n/)
    .map((text, i) => ({ text: text.trim(), top: i, height: 1 }))
    .filter((r) => r.text !== '');
  const receipt = baselineParse(rows);
  return { receipt, matches: baselineMatch(receipt.lines, pending) };
};

const pct = (n: number | null) => (n === null ? '–' : `${(n * 100).toFixed(1)} %`);
const peso = (n: number | null) => (n === null ? '–' : `$${n.toFixed(2)}`);

function table(title: string, rows: [string, Metrics][]): string {
  const head = `| ${title} | Tickets | Tienda | Fecha | Total | Renglones: precisión | Renglones: exhaustividad | Error de precio | Emparejados: exhaustividad | Emparejados: precisión |`;
  const sep = '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |';
  const body = rows.map(
    ([name, m]) =>
      `| ${name} | ${m.tickets} | ${pct(m.storeDetected)} | ${pct(m.date)} | ${pct(m.total)} | ${pct(m.linePrecision)} | ${pct(m.lineRecall)} | ${peso(m.meanAbsPriceError)} | ${pct(m.matchRecall)} | ${pct(m.matchPrecision)} |`,
  );
  return [head, sep, ...body].join('\n');
}

function report(subset: TicketLabel[], heading: string): string {
  const a = evaluate(subset, reader);
  const b = evaluate(subset, baseline);
  const chains = [...new Set([...Object.keys(a.byChain), ...Object.keys(b.byChain)])].sort();
  return [
    `## ${heading}`,
    '',
    `Tickets: ${subset.length}.`,
    '',
    '### Global',
    '',
    table('Método', [
      ['Lector (filas + corrección + emparejamiento difuso)', a.overall],
      ['Línea base (regex por línea, coincidencia exacta)', b.overall],
    ]),
    '',
    '### Por cadena',
    '',
    ...chains.flatMap((chain) => [
      table(chain, [
        ['Lector', a.byChain[chain]!],
        ['Línea base', b.byChain[chain]!],
      ]),
      '',
    ]),
  ].join('\n');
}

const seen = new Map<string, number>();
const tuning: TicketLabel[] = [];
const test: TicketLabel[] = [];
for (const t of labels) {
  const key = t.chain ?? 'otra';
  const n = seen.get(key) ?? 0;
  seen.set(key, n + 1);
  (n < holdout ? tuning : test).push(t);
}

const md =
  holdout > 0
    ? [
        `Fecha de la corrida: ${today}. Ajuste: primeros ${holdout} por cadena; medición: el resto.`,
        '',
        report(test, 'Medición (tickets que no se usaron para ajustar)'),
        '',
        report(tuning, 'Ajuste (optimista: se miró para afinar el lector)'),
      ].join('\n')
    : [`Fecha de la corrida: ${today}.`, '', report(labels, 'Todos los tickets')].join('\n');

console.log(md);

// Detalle de fallos solo en consola: tiene contenido de tickets reales.
for (const t of labels) {
  const p = reader(
    t,
    t.pending.map((name) => ({ id: name.toLowerCase(), name })),
  ).receipt;
  const problems: string[] = [];
  if (p.storeKey !== t.chain) problems.push(`tienda ${p.storeKey} ≠ ${t.chain}`);
  if (p.date !== t.date) problems.push(`fecha ${p.date} ≠ ${t.date}`);
  if (p.total !== t.total) problems.push(`total ${p.total} ≠ ${t.total}`);
  if (problems.length > 0) console.log(`\n${t.id}: ${problems.join('; ')}`);
}

if (out) {
  writeFileSync(out, md + '\n', 'utf8');
  console.log(`\nResumen escrito en ${out}`);
}

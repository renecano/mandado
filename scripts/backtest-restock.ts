/**
 * Backtest de la predicción de recompra con "The Complete Journey" (dunnhumby).
 *
 *   npm run backtest:restock -- --dir ruta/a/dunnhumby [--cut 474] [--out docs/x.md]
 *
 * La carpeta debe tener transaction_data.csv y product.csv (se descargan de
 * https://www.dunnhumby.com/source-files/ ; ver docs/EVALUACION_PREDICCIONES.md). Los datos NO se
 * versionan ni se redistribuyen: solo se publican los agregados.
 */
import { createReadStream, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

import {
  BUCKETS,
  learnPriors,
  maeByBucket,
  METHOD_LABELS,
  METHODS,
  runsOutWithin,
} from '../src/features/restock/backtest';
import { buildSeries, parseProducts } from '../src/features/restock/dunnhumby';

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const dir = flag('--dir');
const out = flag('--out');
if (
  !dir ||
  !existsSync(join(dir, 'transaction_data.csv')) ||
  !existsSync(join(dir, 'product.csv'))
) {
  console.error(
    'Uso: npm run backtest:restock -- --dir <carpeta con transaction_data.csv y product.csv>',
  );
  process.exit(1);
}

async function* lines(file: string): AsyncGenerator<string> {
  const rl = createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity });
  for await (const line of rl) yield line;
}

async function collect(file: string): Promise<string[]> {
  const all: string[] = [];
  for await (const line of lines(file)) all.push(line);
  return all;
}

async function main(dir: string) {
  const products = parseProducts(await collect(join(dir, 'product.csv')));
  // transaction_data.csv pesa ~100 MB: se agrupa al vuelo para no guardar las 2.5 M de filas.
  const txLines = await collect(join(dir, 'transaction_data.csv'));
  const { series, dataEnd } = buildSeries(txLines, products);
  const cut = Number(flag('--cut') ?? Math.round((dataEnd * 2) / 3));

  const usable = series.filter((s) => s.days.length >= 2);
  const priors = learnPriors(series, cut);

  const f = (n: number, d = 2) => (Number.isFinite(n) ? n.toFixed(d) : '–');
  const households = new Set(series.map((s) => s.key.split('|')[0])).size;

  const md: string[] = [
    `Fecha de la corrida: ${new Date().toISOString().slice(0, 10)}.`,
    '',
    `- Hogares: ${households}. Series (hogar × producto): ${series.length}; con 2 compras o más: ${usable.length}.`,
    `- Días de datos: 1–${dataEnd}. Corte: día ${cut} (los valores típicos por categoría se aprenden solo con lo anterior; se mide lo posterior).`,
    `- "Producto" = COMMODITY_DESC; "categoría" = DEPARTMENT; compras del mismo día cuentan una vez; se excluyen devoluciones y cupones.`,
    '',
    '### Error al predecir cuándo se vuelve a comprar (MAE, días; menor es mejor)',
    '',
    `| Intervalos propios previos | Eventos | ${METHODS.map((m) => METHOD_LABELS[m]).join(' | ')} |`,
    `| --- | ---: | ${METHODS.map(() => '---:').join(' | ')} |`,
  ];
  const mae = maeByBucket(series, cut, priors);
  for (const b of [...BUCKETS, 'all'] as const) {
    const label = b === 'all' ? 'Todos' : b === '0' ? '0 (una sola compra: arranque en frío)' : b;
    md.push(
      `| ${label} | ${mae[b].fixed.n} | ${METHODS.map((m) => f(mae[b][m].mae)).join(' | ')} |`,
    );
  }

  for (const horizon of [3, 7, 14]) {
    const r = runsOutWithin(series, cut, dataEnd, horizon, priors);
    md.push(
      '',
      `### "Se acaba en los próximos ${horizon} días" (revisado cada 7 días, productos con ≥2 compras)`,
      '',
      `Momentos evaluados: ${r.n}. Tasa base de positivos (qué tan frecuente es que sí ocurra): ${f(r.baseRate * 100, 1)} %.`,
      '',
      '| Método | Precisión | Exhaustividad | F1 |',
      '| --- | ---: | ---: | ---: |',
      ...METHODS.map(
        (m) =>
          `| ${METHOD_LABELS[m]} | ${f(r[m].precision * 100, 1)} % | ${f(r[m].recall * 100, 1)} % | ${f(r[m].f1 * 100, 1)} % |`,
      ),
    );
  }

  const text = md.join('\n');
  console.log(text);
  if (out) {
    writeFileSync(out, text + '\n', 'utf8');
    console.log(`\nResumen escrito en ${out}`);
  }
}

void main(dir);

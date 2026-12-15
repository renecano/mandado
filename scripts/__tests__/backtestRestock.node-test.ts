import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

/**
 * Humo del backtest con archivos INVENTADOS en el formato de dunnhumby: comprueba que el script
 * corre de punta a punta. Los números reales salen del dataset público (ver
 * docs/EVALUACION_PREDICCIONES.md).
 */
describe('scripts/backtest-restock.ts', () => {
  let dir: string;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'mandado-bt-'));
    writeFileSync(
      join(dir, 'product.csv'),
      [
        'PRODUCT_ID,MANUFACTURER,DEPARTMENT,BRAND,COMMODITY_DESC,SUB_COMMODITY_DESC,CURR_SIZE_OF_PRODUCT',
        '1,1,GROCERY,Private,FLUID MILK PRODUCTS,MILK,1 GAL',
        '2,1,PRODUCE,Private,BANANAS,BANANAS,1 LB',
      ].join('\n'),
    );
    const rows = [
      'household_key,BASKET_ID,DAY,PRODUCT_ID,QUANTITY,SALES_VALUE,STORE_ID,RETAIL_DISC,TRANS_TIME,WEEK_NO,COUPON_DISC,COUPON_MATCH_DISC',
    ];
    for (let h = 1; h <= 30; h++) {
      for (let d = h % 5; d < 300; d += 7 + (h % 3))
        rows.push(`${h},b${h}${d},${d},1,1,2,1,0,0,1,0,0`);
      for (let d = h % 4; d < 300; d += 4 + (h % 2))
        rows.push(`${h},c${h}${d},${d},2,1,1,1,0,0,1,0,0`);
    }
    writeFileSync(join(dir, 'transaction_data.csv'), rows.join('\n'));
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  it('lee los CSV y reporta MAE y clasificación para los cuatro métodos', () => {
    const out = execFileSync(
      process.execPath,
      ['--import', 'tsx', 'scripts/backtest-restock.ts', '--dir', dir],
      { encoding: 'utf8' },
    );
    assert.match(out, /Hogares: 30/);
    assert.match(out, /MAE, días/);
    for (const label of [
      'Intervalo fijo',
      'Último intervalo',
      'Mediana de intervalos',
      'el método de la app',
    ]) {
      assert.ok(out.includes(label), label);
    }
    assert.match(out, /Se acaba en los próximos 7 días/);
  });

  it('sin carpeta de datos explica cómo usarlo y falla', () => {
    assert.throws(
      () =>
        execFileSync(process.execPath, ['--import', 'tsx', 'scripts/backtest-restock.ts'], {
          encoding: 'utf8',
          stdio: 'pipe',
        }),
      /Command failed/,
    );
  });
});

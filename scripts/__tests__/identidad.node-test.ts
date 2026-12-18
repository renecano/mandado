// El ícono sale de un solo ajuste (identidad.config.json) y los recursos de assets/ tienen el tamaño que exige Android.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import sharp from 'sharp';

import { VARIANTS, contrast, svgFor } from '../make-icons';

const root = join(__dirname, '..', '..');
const config = JSON.parse(readFileSync(join(root, 'identidad.config.json'), 'utf8')) as {
  variante: string;
};

describe('identidad visual', () => {
  it('la variante configurada existe', () => {
    assert.ok(VARIANTS.some((v) => v.id === config.variante));
  });

  it('los recursos de assets/ tienen el tamaño esperado', async () => {
    const size = async (f: string) => {
      const m = await sharp(join(root, 'assets', f)).metadata();
      return `${m.width}x${m.height}`;
    };
    assert.equal(await size('icon.png'), '1024x1024');
    assert.equal(await size('android-icon-foreground.png'), '1024x1024');
    assert.equal(await size('android-icon-background.png'), '1024x1024');
    assert.equal(await size('android-icon-monochrome.png'), '1024x1024');
    assert.equal(await size('splash-icon.png'), '1024x1024');
    assert.equal(await size('splash-icon-dark.png'), '1024x1024');
    assert.equal(await size('notification-icon.png'), '96x96');
  });

  it('el ícono de notificación es blanco con transparencia (Android solo usa el alfa)', async () => {
    const { data, info } = await sharp(join(root, 'assets', 'notification-icon.png'))
      .raw()
      .toBuffer({ resolveWithObject: true });
    let opaque = 0;
    let transparent = 0;
    for (let i = 0; i < data.length; i += info.channels) {
      const a = data[i + 3]!;
      if (a > 200) {
        opaque++;
        assert.ok(
          data[i]! > 240 && data[i + 1]! > 240 && data[i + 2]! > 240,
          'píxel opaco no blanco',
        );
      }
      if (a < 10) transparent++;
    }
    assert.ok(opaque > 300, 'la silueta debe tener cuerpo');
    assert.ok(transparent > opaque, 'el fondo debe ser transparente');
  });

  it('cada variante genera un SVG válido y legible a 48 px', async () => {
    for (const v of VARIANTS) {
      const buf = await sharp(Buffer.from(svgFor(v, 'dark', 48)))
        .raw()
        .toBuffer();
      assert.ok(buf.length === 48 * 48 * 4, v.id);
    }
  });

  it('el contraste de la marca contra su fondo es al menos 3:1 (elemento gráfico, WCAG 1.4.11)', () => {
    assert.ok(contrast('#F59E0B', '#1A1917') >= 3);
    assert.ok(contrast('#D97706', '#FAFAF7') >= 3);
    assert.ok(contrast('#F59E0B', '#121110') >= 3);
  });

  it('app.json usa los recursos generados', () => {
    const app = readFileSync(join(root, 'app.json'), 'utf8');
    for (const f of [
      'splash-icon.png',
      'splash-icon-dark.png',
      'notification-icon.png',
      'android-icon-monochrome.png',
    ]) {
      assert.ok(app.includes(f), f);
    }
  });
});

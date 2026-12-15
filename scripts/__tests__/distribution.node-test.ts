// Decisión de ADR 0010: la app no se publica. Estas pruebas evitan que vuelvan a colarse piezas de
// publicación, y que la pantalla de medición llegue al APK que se instala.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('distribución personal (ADR 0010)', () => {
  it('no hay carpeta web/, aviso público ni borrador de Play', () => {
    for (const p of [
      'web',
      'docs/PRIVACIDAD.md',
      'docs/PLAY_DATA_SAFETY.md',
      'docs/PUBLICAR_WEB.md',
    ]) {
      assert.ok(!existsSync(join(root, p)), `${p} no debería existir`);
    }
  });

  it('no hay App Links ni perfil production en la configuración', () => {
    assert.ok(!read('app.json').includes('intentFilters'));
    const eas = JSON.parse(read('eas.json')) as {
      build: Record<string, { env?: Record<string, string> }>;
      submit?: unknown;
    };
    assert.deepEqual(Object.keys(eas.build).sort(), ['development', 'measure', 'preview']);
    assert.equal(eas.submit, undefined);
  });

  it('EXPO_PUBLIC_MEASURE solo se fija en el perfil measure', () => {
    const eas = JSON.parse(read('eas.json')) as {
      build: Record<string, { env?: Record<string, string> }>;
    };
    for (const [name, profile] of Object.entries(eas.build)) {
      const has = profile.env?.EXPO_PUBLIC_MEASURE === '1';
      assert.equal(has, name === 'measure', `perfil ${name}`);
    }
    for (const file of ['app.json', '.env.example']) {
      assert.ok(!/^[^#\n]*EXPO_PUBLIC_MEASURE/m.test(read(file)), file);
    }
  });

  it('el README declara que no se publica y qué faltaría', () => {
    const readme = read('README.md');
    assert.match(readme, /## Qué faltaría para publicarla/);
    for (const word of [
      'privacidad',
      'Google Play',
      'App Links',
      'producción',
      'Cuentas de tienda',
    ]) {
      assert.ok(readme.includes(word), word);
    }
  });
});

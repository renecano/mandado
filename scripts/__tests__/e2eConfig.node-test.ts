// El interruptor de la entrada con contraseña no debe llegar nunca a un build que se instala.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { E2E_EMAIL } from '../e2e-users';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('configuración E2E', () => {
  it('ni EAS ni app.json ni app.config.js fijan EXPO_PUBLIC_E2E', () => {
    for (const file of ['eas.json', 'app.json', 'app.config.js', '.env.example']) {
      assert.ok(!/^[^#\n]*EXPO_PUBLIC_E2E/m.test(read(file)), `${file} fija EXPO_PUBLIC_E2E`);
    }
  });

  it('solo el workflow E2E lo activa, y solo manualmente y por la persona dueña', () => {
    const e2e = read('.github/workflows/e2e.yml');
    assert.match(e2e, /EXPO_PUBLIC_E2E: '1'/);
    assert.match(e2e, /on:\s+workflow_dispatch:/);
    assert.match(e2e, /github\.actor == github\.repository_owner/);
    for (const file of ['ci.yml', 'bench.yml']) {
      assert.ok(!read(`.github/workflows/${file}`).includes('EXPO_PUBLIC_E2E'), file);
    }
  });

  it('el E2E es hermético: no usa secretos y el permiso http local no está en las configuraciones de EAS', () => {
    assert.ok(!read('.github/workflows/e2e.yml').includes('secrets.'));
    for (const file of ['eas.json', 'app.json', '.env.example']) {
      assert.ok(!read(file).includes('E2E_CLEARTEXT'), `${file} fija E2E_CLEARTEXT`);
    }
    assert.match(read('app.config.js'), /E2E_CLEARTEXT === '1'/);
  });

  it('los workflows pesados son manuales: no corren en pull requests ni en push', () => {
    for (const file of ['e2e.yml', 'bench.yml']) {
      const text = read(`.github/workflows/${file}`);
      assert.ok(!/^\s+(pull_request|push|pull_request_target):/m.test(text), file);
    }
  });

  it('la limpieza solo toca cuentas con el patrón de pruebas', () => {
    assert.ok(E2E_EMAIL.test('mandado-e2e-a1b2c3@example.test'));
    for (const email of [
      'ana@example.test',
      'mandado-bench-1@example.test',
      'mandado-e2e-x@gmail.com',
      '',
    ]) {
      assert.ok(!E2E_EMAIL.test(email), email);
    }
  });

  it('los flujos de Maestro apuntan al id de la app y usan solo variables de entorno para credenciales', () => {
    const appId = (JSON.parse(read('app.json')) as { expo: { android: { package: string } } }).expo
      .android.package;
    for (const flow of [
      '01-recorrido-claro.yaml',
      '02-oscuro-y-borrar-cuenta.yaml',
      '03-hogar-demo.yaml',
    ]) {
      const text = read(`.maestro/${flow}`);
      assert.ok(text.includes(`appId: ${appId}`), flow);
      assert.ok(!/password\s*:\s*\S/i.test(text), `${flow} trae una contraseña`);
    }
  });
});

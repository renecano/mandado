// app.config.js: el build de medición convive con el normal y el resto de las variables no cambian el paquete.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';

const root = join(__dirname, '..', '..');
const req = createRequire(join(root, 'package.json'));
const base = req('./app.json').expo as {
  android: { package: string };
  scheme: string;
  name: string;
  plugins: unknown[];
};

function build(env: Record<string, string>) {
  const keep = { ...process.env };
  Object.assign(process.env, env);
  try {
    delete req.cache[req.resolve('./app.config.js')];
    return (req('./app.config.js') as (a: { config: typeof base }) => typeof base)({
      config: base,
    });
  } finally {
    for (const k of Object.keys(env)) delete process.env[k];
    Object.assign(process.env, keep);
  }
}

describe('app.config.js', () => {
  afterEach(() => {
    delete process.env.EXPO_PUBLIC_MEASURE;
    delete process.env.E2E_CLEARTEXT;
  });

  it('sin variables deja el paquete, el nombre y el esquema de app.json', () => {
    const c = build({});
    assert.equal(c.android.package, base.android.package);
    assert.equal(c.scheme, base.scheme);
    assert.equal(c.name, base.name);
  });

  it('el build de medición usa otro applicationId, nombre y esquema', () => {
    const c = build({ EXPO_PUBLIC_MEASURE: '1' });
    assert.equal(c.android.package, `${base.android.package}.measure`);
    assert.notEqual(c.scheme, base.scheme);
    assert.notEqual(c.name, base.name);
  });

  it('el permiso http local solo se agrega con E2E_CLEARTEXT=1', () => {
    assert.ok(!build({}).plugins.includes('./plugins/withE2ECleartext'));
    assert.ok(build({ E2E_CLEARTEXT: '1' }).plugins.includes('./plugins/withE2ECleartext'));
  });
});

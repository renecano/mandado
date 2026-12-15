// Los archivos de web/ (para renecano.com) deben coincidir con la app: si no, el App Link no abre.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { INVITE_WEB_PATH } from '../links';

const root = join(__dirname, '..', '..', '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const appJson = JSON.parse(read('app.json')) as {
  expo: {
    android: {
      package: string;
      intentFilters: {
        autoVerify: boolean;
        data: { scheme: string; host: string; pathPrefix: string }[];
      }[];
    };
  };
};

describe('web/ y app.json', () => {
  it('assetlinks.json apunta al paquete de Android de la app', () => {
    const links = JSON.parse(read('web/.well-known/assetlinks.json')) as {
      relation: string[];
      target:
        | { namespace: string; package_name: string; sha256_cert_fingerprints: string[] }[]
        | {
            namespace: string;
            package_name: string;
            sha256_cert_fingerprints: string[];
          };
    }[];
    assert.equal(links.length, 1);
    const target = links[0]!.target as { namespace: string; package_name: string };
    assert.equal(target.namespace, 'android_app');
    assert.equal(target.package_name, appJson.expo.android.package);
    assert.deepEqual(links[0]!.relation, ['delegate_permission/common.handle_all_urls']);
  });

  it('el intent filter verifica el mismo dominio y ruta que usa el enlace compartido', () => {
    const [filter] = appJson.expo.android.intentFilters;
    assert.equal(filter?.autoVerify, true);
    assert.deepEqual(filter?.data, [
      { scheme: 'https', host: 'renecano.com', pathPrefix: INVITE_WEB_PATH },
    ]);
  });

  it('la página de invitación valida el mismo alfabeto de códigos que la app y la ruta existe', () => {
    const page = read('web/mandado/invitar/index.html');
    assert.ok(page.includes('[A-HJ-NP-Z2-9]{6}'));
    assert.ok(page.includes('mandado://invite/'));
    assert.ok(read('web/_redirects').includes(`${INVITE_WEB_PATH}/*`));
  });

  it('el aviso de privacidad cubre cada tipo de dato que guarda la app y a cada proveedor', () => {
    const page = read('web/mandado/privacidad/index.html');
    for (const word of [
      'Correo electrónico',
      'Tickets de compra',
      'La foto del ticket no se guarda',
      'Historial de actividad',
      'Supabase',
      'PowerSync',
      'Resend',
      'Firebase',
      'Borrar mi cuenta',
      'ARCO',
    ]) {
      assert.ok(page.includes(word), `falta: ${word}`);
    }
  });
});

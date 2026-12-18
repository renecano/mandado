/**
 * Copia a docs/capturas las capturas y el GIF que deja el E2E hermético (artefacto
 * `e2e-capturas-y-reporte`), reducidas para el README. No incluye la pantalla de entrada: tiene los campos
 * de la puerta de pruebas.
 *
 *   gh run download <id> -n e2e-capturas-y-reporte -D <carpeta>
 *   npx tsx scripts/copy-captures.ts <carpeta>
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import sharp from 'sharp';

export const CAPTURES: readonly [source: string, target: string][] = [
  ['02-inicio-con-hogar-sembrado', 'inicio'],
  ['04-lista', 'lista'],
  ['05-lista-palomeada', 'lista-palomeada'],
  ['22-sugerencias', 'sugerencias'],
  ['24-tiendas-y-precios', 'tiendas-y-precios'],
  ['25-comentarios', 'comentarios'],
  ['27-voy-a-costco', 'voy-a-costco'],
  ['28-historial', 'historial'],
  ['08-inicio-oscuro', 'inicio-oscuro'],
  ['09-lista-oscuro', 'lista-oscuro'],
];

export const WIDTH = 360;

function find(dir: string, name: string): string | null {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) {
      const hit = find(p, name);
      if (hit) return hit;
    } else if (entry === `${name}.png`) return p;
  }
  return null;
}

async function main() {
  const from = process.argv[2];
  if (!from) throw new Error('Uso: npx tsx scripts/copy-captures.ts <carpeta del artefacto>');
  const out = join(__dirname, '..', 'docs', 'capturas');
  mkdirSync(out, { recursive: true });
  for (const [source, target] of CAPTURES) {
    const file = find(from, source);
    if (!file) {
      console.warn(`falta ${source}`);
      continue;
    }
    await sharp(file)
      .resize({ width: WIDTH })
      .png({ compressionLevel: 9, palette: true })
      .toFile(join(out, `${target}.png`));
    console.log(`${source} → docs/capturas/${target}.png`);
  }
  const gif = join(from, 'demo.gif');
  if (existsSync(gif)) {
    copyFileSync(gif, join(out, 'demo.gif'));
    console.log('demo.gif copiado');
  }
}

if (require.main === module) void main();

/**
 * Genera todos los recursos gráficos de la app desde la variante de ícono activa (identidad.config.json).
 *
 *   npm run assets:icons                 → assets/*.png de la variante activa
 *   npm run assets:icons -- --hoja       → además, SVG de cada variante y la hoja comparativa en docs/identidad/
 *   npm run assets:icons -- --variante c1-asa-afinada   → prueba otra variante sin tocar la config
 *
 * Para cambiar de ícono basta editar `variante` en identidad.config.json y correr el script (ver docs/identidad/README.md).
 * Todo es dibujo propio en SVG: no hay recursos de terceros ni licencias que atribuir.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import sharp, { type OverlayOptions } from 'sharp';

type Theme = {
  tile: [string, string];
  fillTop: string;
  fillBot: string;
  hi: string;
  shade: string;
};

const THEMES: Record<'dark' | 'light' | 'mono', Theme> = {
  dark: {
    tile: ['#2B2824', '#1A1917'],
    fillTop: '#FCD34D',
    fillBot: '#F59E0B',
    hi: '#FFF3C4',
    shade: '#B45309',
  },
  light: {
    tile: ['#FFFFFF', '#F1EFE8'],
    fillTop: '#D97706',
    fillBot: '#92400E',
    hi: '#FBBF24',
    shade: '#6B2D08',
  },
  mono: {
    tile: ['#000000', '#000000'],
    fillTop: '#FFFFFF',
    fillBot: '#FFFFFF',
    hi: '#FFFFFF',
    shade: '#FFFFFF',
  },
};

// Geometría de la M dibujada a medida (lienzo 512): postes de 52, picos planos y valle con muesca.
const M = 'M128 404V246H180L256 332 332 246H384V404H332V322L256 404 180 322V404Z';

type Variant = { id: string; title: string; cy: number; mark: (t: Theme, mono: boolean) => string };

export const VARIANTS: Variant[] = [
  {
    id: 'c1-asa-afinada',
    title: 'C1 · asa afinada',
    cy: 257,
    mark: (t, mono) => `
    <path d="${M}" fill="url(#f)"/>
    <path d="M128 256C128 150 190 104 256 104S384 150 384 256H354C354 170 306 134 256 134S158 170 158 256Z" fill="url(#f)"/>
    ${mono ? '' : `<path d="M180 246L256 332 332 246" fill="none" stroke="${t.hi}" stroke-opacity=".5" stroke-width="3" stroke-linejoin="round"/>`}`,
  },
  {
    id: 'c2-cinta-plegada',
    title: 'C2 · cinta plegada',
    cy: 272,
    mark: (t, mono) => `
    <path d="M128 404V256C128 176 186 134 256 134S384 176 384 256H356C356 196 310 164 256 164S156 196 156 256Z" fill="url(#f)"/>
    <path d="M128 404V246H180L256 332V404L180 322V404Z" fill="url(#f)" stroke="url(#f)" stroke-width="6" stroke-linejoin="round"/>
    <path d="M384 404V246H332L256 332V404L332 322V404Z" fill="${t.shade}" stroke="${t.shade}" stroke-width="6" stroke-linejoin="round"/>
    ${mono ? '' : `<path d="M128 256C128 176 186 134 256 134" fill="none" stroke="${t.hi}" stroke-opacity=".55" stroke-width="3"/>`}`,
  },
  {
    id: 'c3-canasta-remaches',
    title: 'C3 · canasta con remaches',
    cy: 260,
    mark: (t, mono) => `
    <path d="M144 410L120 262 176 246 256 336 336 246 392 262 368 410H324L322 346 256 410 190 346 188 410Z" fill="url(#f)"/>
    <path d="M148 258C148 156 202 122 256 122S364 156 364 258" fill="none" stroke="url(#f)" stroke-width="28" stroke-linecap="round"/>
    <circle cx="148" cy="262" r="24" fill="url(#f)"/><circle cx="364" cy="262" r="24" fill="url(#f)"/>
    ${mono ? '' : `<path d="M176 246L256 336 336 246" fill="none" stroke="${t.hi}" stroke-opacity=".45" stroke-width="3"/>`}`,
  },
  {
    // Cuerpo y asa de C3 con el pliegue en dos tonos de C2 (la mitad derecha de la M, más oscura).
    id: 'c3-pliegue',
    title: 'C3 con el pliegue de C2',
    cy: 260,
    mark: (t, mono) => `
    <path d="M144 410L120 262 176 246 256 336V410L190 346 188 410Z" fill="url(#f)"/>
    <path d="M256 336 336 246 392 262 368 410H324L322 346 256 410Z" fill="${t.shade}"/>
    <path d="M148 258C148 156 202 122 256 122S364 156 364 258" fill="none" stroke="url(#f)" stroke-width="28" stroke-linecap="round"/>
    <circle cx="148" cy="262" r="24" fill="url(#f)"/><circle cx="364" cy="262" r="24" fill="${t.shade}"/>
    ${mono ? '' : `<path d="M176 246L256 336" fill="none" stroke="${t.hi}" stroke-opacity=".45" stroke-width="3"/>`}`,
  },
];

type Opts = { tile?: 'rounded' | 'square' | 'none'; scale?: number; shadow?: boolean };

/** SVG de 512x512 con la marca centrada; `scale` 1 = tamaño de la hoja comparativa. */
export function svgFor(v: Variant, theme: keyof typeof THEMES, size: number, o: Opts = {}): string {
  const t = THEMES[theme];
  const { tile = 'rounded', scale = 1, shadow = theme !== 'mono' } = o;
  const dy = 256 - v.cy;
  const tx = 256 * (1 - scale);
  const ty = 256 * (1 - scale) + dy * scale;
  const rect =
    tile === 'none'
      ? ''
      : `<rect width="512" height="512" ${tile === 'rounded' ? 'rx="112"' : ''} fill="url(#bg)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.tile[0]}"/><stop offset="1" stop-color="${t.tile[1]}"/></linearGradient>
    <linearGradient id="f" x1="0" y1="70" x2="0" y2="420" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${t.fillTop}"/><stop offset="1" stop-color="${t.fillBot}"/></linearGradient>
    <filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur in="SourceAlpha" stdDeviation="9"/><feOffset dy="9"/><feComponentTransfer><feFuncA type="linear" slope=".38"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  ${rect}
  <g transform="translate(${tx} ${ty}) scale(${scale})" ${shadow ? 'filter="url(#sh)"' : ''}>${v.mark(t, theme === 'mono')}</g>
</svg>`;
}

const png = (svg: string) => sharp(Buffer.from(svg)).png().toBuffer();

/** Contraste WCAG entre dos colores #RRGGBB. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(bl!);
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

function activeVariant(argv: string[]): Variant {
  const i = argv.indexOf('--variante');
  const config = JSON.parse(readFileSync('identidad.config.json', 'utf8')) as { variante: string };
  const id = i >= 0 ? argv[i + 1] : config.variante;
  const v = VARIANTS.find((x) => x.id === id);
  if (!v)
    throw new Error(
      `Variante desconocida «${id}». Opciones: ${VARIANTS.map((x) => x.id).join(', ')}`,
    );
  return v;
}

async function writeAssets(v: Variant) {
  const out = (name: string) => join('assets', name);
  const dark = THEMES.dark;
  // Ícono (1024, cuadrado completo: cada sistema le pone su máscara).
  await sharp(Buffer.from(svgFor(v, 'dark', 1024, { tile: 'square', scale: 1 })))
    .png()
    .toFile(out('icon.png'));
  // Adaptativo de Android: la zona segura es un círculo de 66/108 del lienzo, así que la marca va más chica.
  await sharp(Buffer.from(svgFor(v, 'dark', 1024, { tile: 'none', scale: 0.74 })))
    .png()
    .toFile(out('android-icon-foreground.png'));
  await sharp(
    Buffer.from(svgFor(v, 'dark', 1024, { tile: 'square', scale: 0 }).replace(/<g .*<\/g>/s, '')),
  )
    .png()
    .toFile(out('android-icon-background.png'));
  await sharp(Buffer.from(svgFor(v, 'mono', 1024, { tile: 'none', scale: 0.74, shadow: false })))
    .png()
    .toFile(out('android-icon-monochrome.png'));
  // Splash: marca sola; la clara para fondo crema y la oscura para fondo oscuro.
  await sharp(Buffer.from(svgFor(v, 'light', 1024, { tile: 'none', scale: 1 })))
    .png()
    .toFile(out('splash-icon.png'));
  await sharp(Buffer.from(svgFor(v, 'dark', 1024, { tile: 'none', scale: 1 })))
    .png()
    .toFile(out('splash-icon-dark.png'));
  // Notificación: silueta blanca sobre transparente (Android solo usa el canal alfa).
  await sharp(Buffer.from(svgFor(v, 'mono', 96, { tile: 'none', scale: 1.05, shadow: false })))
    .png()
    .toFile(out('notification-icon.png'));
  await sharp(Buffer.from(svgFor(v, 'dark', 48, { tile: 'rounded', scale: 1 })))
    .png()
    .toFile(out('favicon.png'));

  const report = [
    ['marca ámbar sobre el mosaico oscuro', contrast(dark.fillBot, dark.tile[1])],
    ['marca ámbar clara sobre el mosaico oscuro', contrast(dark.fillTop, dark.tile[1])],
    ['marca clara (splash) sobre fondo crema #FAFAF7', contrast(THEMES.light.fillTop, '#FAFAF7')],
    ['marca oscura (splash) sobre fondo #121110', contrast(dark.fillBot, '#121110')],
  ] as const;
  console.log(`Variante activa: ${v.title}`);
  for (const [name, c] of report)
    console.log(`  contraste ${name}: ${c.toFixed(2)}:1 ${c >= 3 ? 'OK (≥3:1, gráfico)' : 'BAJO'}`);
}

async function writeGallery() {
  const dir = join('docs', 'identidad');
  mkdirSync(dir, { recursive: true });
  for (const v of VARIANTS) writeFileSync(join(dir, `${v.id}.svg`), svgFor(v, 'dark', 512));
  const N = VARIANTS.length;
  const W = N * 300 + 20;
  const comps: OverlayOptions[] = [];
  const block = (color: string, w: number, h: number) =>
    sharp({ create: { width: w, height: h, channels: 4, background: color } })
      .png()
      .toBuffer();
  let x = 20;
  for (const v of VARIANTS) {
    comps.push({ input: await png(svgFor(v, 'dark', 256)), left: x, top: 20 });
    comps.push({ input: await png(svgFor(v, 'light', 256)), left: x, top: 290 });
    comps.push({ input: await block('#EDEBE4', 120, 100), left: x, top: 560 });
    comps.push({ input: await png(svgFor(v, 'dark', 48)), left: x + 12, top: 586 });
    comps.push({ input: await png(svgFor(v, 'light', 48)), left: x + 66, top: 586 });
    comps.push({ input: await block('#0B0B0A', 120, 100), left: x + 128, top: 560 });
    comps.push({ input: await png(svgFor(v, 'dark', 48)), left: x + 140, top: 586 });
    comps.push({ input: await png(svgFor(v, 'light', 48)), left: x + 194, top: 586 });
    x += 300;
  }
  await sharp({ create: { width: W, height: 660, channels: 4, background: '#FFFFFF' } })
    .composite(comps)
    .png()
    .toFile(join(dir, 'variantes.png'));
  console.log(`Hoja comparativa y SVG de ${N} variantes en ${dir}`);
}

async function main() {
  const argv = process.argv.slice(2);
  await writeAssets(activeVariant(argv));
  if (argv.includes('--hoja')) await writeGallery();
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

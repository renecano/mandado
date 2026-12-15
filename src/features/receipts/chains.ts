import { normalizeName } from './text';
import type { Row } from './model';

/**
 * Cadenas del catálogo y cómo se imprimen en el ticket. El ORDEN importa: Sam's Club y Bodega
 * Aurrerá también imprimen la razón social de Walmart ("NUEVA WAL MART DE MEXICO"), así que se
 * revisan antes que Walmart.
 *
 * Las variantes son nombres comerciales; no se usan RFC porque no están verificados contra tickets.
 */
export const CHAIN_ALIASES: readonly { key: string; aliases: readonly string[] }[] = [
  { key: 'sams-club', aliases: ['samsclub', 'sams club', 'sam s club'] },
  { key: 'bodega-aurrera', aliases: ['bodega aurrera', 'bodegaaurrera', 'aurrera'] },
  { key: 'costco', aliases: ['costco'] },
  { key: 'soriana', aliases: ['soriana'] },
  { key: 'chedraui', aliases: ['chedraui'] },
  { key: 'la-comer', aliases: ['la comer', 'lacomer', 'city market', 'citymarket', 'fresko'] },
  { key: 'garis', aliases: ['garis'] },
  { key: 'oxxo', aliases: ['oxxo'] },
  { key: 'walmart', aliases: ['walmart', 'wal mart'] },
];

/** El OCR confunde cifras con letras; para comparar nombres se igualan. */
function fold(compact: string): string {
  return compact.replace(/0/g, 'o').replace(/1/g, 'l').replace(/5/g, 's').replace(/8/g, 'b');
}

const compact = (text: string) => fold(normalizeName(text).replace(/ /g, ''));

/** ¿`alias` aparece en `row`? Cortos: exacto; de 8+ letras: tolera una letra mal leída. */
function contains(rowCompact: string, aliasCompact: string): boolean {
  if (rowCompact.includes(aliasCompact)) return true;
  if (aliasCompact.length < 8) return false;
  const n = aliasCompact.length;
  for (let len = n - 1; len <= n + 1; len++) {
    for (let i = 0; i + len <= rowCompact.length; i++) {
      if (distanceAtMostOne(rowCompact.slice(i, i + len), aliasCompact)) return true;
    }
  }
  return false;
}

function distanceAtMostOne(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** Palabra suelta (para nombres cortos como "OXXO" o "GARIS", que dentro de otra palabra no cuentan). */
function hasWord(row: string, alias: string): boolean {
  const words = normalizeName(row)
    .split(' ')
    .map((w) => fold(w));
  return words.includes(fold(alias.replace(/ /g, '')));
}

export type StoreAlias = { key: string; aliases: readonly string[] };

/**
 * Detecta la tienda. Mira primero el encabezado (las primeras filas) y luego todo el ticket;
 * dentro de cada zona respeta el orden de `CHAIN_ALIASES`. Las tiendas propias del hogar
 * (`extra`) se revisan antes que el catálogo, para que "Tienda de Doña Mary" gane.
 */
export function detectStore(
  rows: readonly Row[],
  extra: readonly StoreAlias[] = [],
  headerRows = 14,
): string | null {
  const zones = [rows.slice(0, headerRows), rows.slice(headerRows)];
  const chains = [...extra, ...CHAIN_ALIASES];
  for (const zone of zones) {
    for (const chain of chains) {
      for (const alias of chain.aliases) {
        const aliasCompact = compact(alias);
        if (aliasCompact.length < 3) continue;
        const short = aliasCompact.length < 6;
        const hit = zone.some((row) =>
          short ? hasWord(row.text, alias) : contains(compact(row.text), aliasCompact),
        );
        if (hit) return chain.key;
      }
    }
  }
  return null;
}

/** Primer renglón de encabezado con letras que parece un nombre (para sugerir una tienda nueva). */
export function guessStoreName(rows: readonly Row[], headerRows = 6): string | null {
  for (const row of rows.slice(0, headerRows)) {
    const letters = (row.text.match(/\p{L}/gu) ?? []).length;
    const digits = (row.text.match(/\d/g) ?? []).length;
    if (letters >= 4 && digits <= 2 && row.text.length <= 40) {
      return row.text.replace(/\s+/g, ' ').trim();
    }
  }
  return null;
}

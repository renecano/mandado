import type { ParsedLine } from './model';
import { editDistance, normalizeName } from './text';

export type PendingItem = { id: string; name: string };
export type LineMatch = { lineIndex: number; itemId: string; score: number };

/** Con esta puntuación o más, el emparejamiento sale marcado; entre SUGGEST y AUTO solo se ofrece. */
export const AUTO_MATCH = 0.7;
export const SUGGEST_MATCH = 0.5;

const STOPWORDS = new Set([
  'de',
  'del',
  'la',
  'el',
  'los',
  'las',
  'con',
  'sin',
  'para',
  'y',
  'en',
  'un',
  'una',
  'c',
  's',
  'x',
  'por',
]);
// Medidas y empaques: no distinguen un producto de otro en una lista de súper.
const UNITS = new Set([
  'kg',
  'kgs',
  'g',
  'gr',
  'grs',
  'ml',
  'l',
  'lt',
  'lts',
  'pza',
  'pzas',
  'pz',
  'oz',
  'cm',
  'pk',
  'paq',
]);
const SIZE = /^\d+([.,]\d+)?(kg|kgs|g|gr|grs|ml|l|lt|lts|pz|pza|pzas|oz|cm|pk)?$/;

/** Palabras que distinguen el producto: sin artículos, medidas ni números sueltos. */
export function tokens(text: string): string[] {
  return normalizeName(text)
    .split(' ')
    .filter((t) => t !== '' && !STOPWORDS.has(t) && !UNITS.has(t) && !SIZE.test(t));
}

const singular = (t: string) => (t.length > 3 ? t.replace(/(es|s)$/, '') : t);

function isSubsequence(short: string, long: string): boolean {
  let i = 0;
  for (const ch of long) if (ch === short[i]) i++;
  return i === short.length;
}

/** Qué tanto se parece una palabra del ticket (abreviada o mal leída) a una de la lista. */
export function tokenScore(item: string, line: string): number {
  if (item === line) return 1;
  if (singular(item) === singular(line)) return 0.95;
  const [short, long] = item.length <= line.length ? [item, line] : [line, item];
  // Tickets truncan palabras: "DETERG" por "detergente".
  if (short.length >= 3 && long.startsWith(short) && short.length / long.length >= 0.5) return 0.85;
  // Y las abrevian quitando vocales: "LCH" por "leche", "QSO" por "queso".
  if (
    short.length >= 3 &&
    short[0] === long[0] &&
    isSubsequence(short, long) &&
    short.length / long.length >= 0.5
  ) {
    return 0.7;
  }
  if (long.length >= 4) {
    const sim = 1 - editDistance(item, line) / long.length;
    if (sim >= 0.8) return sim * 0.9;
  }
  return 0;
}

const weight = (token: string) => Math.min(Math.max(token.length, 3), 8);

/**
 * Parecido entre un artículo pendiente y la descripción de un renglón, de 0 a 1.
 * Casi todo cuenta que se encuentren TODAS las palabras del artículo ("leche entera" no se
 * empareja con "LECHE DESLACTOSADA"); un poco, que el renglón no traiga mucho de más.
 */
export function matchScore(itemName: string, description: string): number {
  const item = tokens(itemName);
  const line = tokens(description);
  if (item.length === 0 || line.length === 0) return 0;
  const used = new Set<number>();
  let hit = 0;
  let total = 0;
  let lineHit = 0;
  for (const it of item) {
    total += weight(it);
    let best = 0;
    let bestAt = -1;
    line.forEach((lt, i) => {
      if (used.has(i)) return;
      const s = tokenScore(it, lt);
      if (s > best) {
        best = s;
        bestAt = i;
      }
    });
    if (bestAt >= 0) {
      used.add(bestAt);
      hit += weight(it) * best;
      lineHit += weight(line[bestAt]!);
    }
  }
  const lineWeight = line.reduce((s, t) => s + weight(t), 0);
  const coverage = hit / total;
  const precision = lineHit / lineWeight;
  return 0.75 * coverage + 0.25 * precision * Math.min(1, coverage * 1.2);
}

/**
 * Empareja renglones con artículos pendientes, uno a uno (un artículo no se marca dos veces).
 * Devuelve solo los pares con `SUGGEST_MATCH` o más, de mejor a peor.
 */
export function matchLines(
  lines: readonly ParsedLine[],
  items: readonly PendingItem[],
): LineMatch[] {
  const pairs: LineMatch[] = [];
  lines.forEach((line, lineIndex) => {
    for (const item of items) {
      const score = matchScore(item.name, line.description);
      if (score >= SUGGEST_MATCH) pairs.push({ lineIndex, itemId: item.id, score });
    }
  });
  pairs.sort((a, b) => b.score - a.score || a.lineIndex - b.lineIndex);
  const lineTaken = new Set<number>();
  const itemTaken = new Set<string>();
  const result: LineMatch[] = [];
  for (const pair of pairs) {
    if (lineTaken.has(pair.lineIndex) || itemTaken.has(pair.itemId)) continue;
    lineTaken.add(pair.lineIndex);
    itemTaken.add(pair.itemId);
    result.push(pair);
  }
  return result;
}

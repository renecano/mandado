/**
 * Normalización de texto compartida por el lector de tickets y el emparejamiento.
 * `normalizeName` es la misma regla que `public.item_key` en Postgres (hay una prueba que
 * compara ambas con los mismos casos): la clave de producto del historial de compras.
 */
const ACCENTS: Record<string, string> = {
  Á: 'A',
  É: 'E',
  Í: 'I',
  Ó: 'O',
  Ú: 'U',
  Ü: 'U',
  Ñ: 'N',
  á: 'a',
  é: 'e',
  í: 'i',
  ó: 'o',
  ú: 'u',
  ü: 'u',
  ñ: 'n',
};

export function stripAccents(text: string): string {
  return text.replace(/[ÁÉÍÓÚÜÑáéíóúüñ]/g, (c) => ACCENTS[c] ?? c);
}

/** Minúsculas sin acentos, solo [a-z0-9] separados por un espacio. Igual a `item_key`. */
export function normalizeName(text: string): string {
  return stripAccents(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Distancia de Levenshtein (inserción, borrado, sustitución). */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      row[j] = Math.min((prev[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
    }
    prev = row;
  }
  return prev[b.length] ?? 0;
}

/** 1 = iguales, 0 = nada en común. */
export function similarity(a: string, b: string): number {
  const longest = Math.max(a.length, b.length);
  return longest === 0 ? 1 : 1 - editDistance(a, b) / longest;
}

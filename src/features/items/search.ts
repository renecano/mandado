import { normalizeName } from '@/data/duplicates';

import { CATALOG, type CatalogEntry } from './catalog';

const INDEX = CATALOG.map((entry) => ({ entry, key: normalizeName(entry.name) }));

/**
 * Autocompletado: coincidencias que empiezan con la búsqueda, luego las que tienen una
 * palabra que empieza con ella y luego las que la contienen. Sin acentos ni mayúsculas.
 */
export function searchCatalog(query: string, limit = 6): CatalogEntry[] {
  const q = normalizeName(query);
  if (q.length === 0) return [];
  const scored: { entry: CatalogEntry; score: number; len: number }[] = [];
  for (const { entry, key } of INDEX) {
    let score = -1;
    if (key.startsWith(q)) score = 0;
    else if (key.split(' ').some((w) => w.startsWith(q))) score = 1;
    else if (key.includes(q)) score = 2;
    if (score >= 0) scored.push({ entry, score, len: key.length });
  }
  scored.sort(
    (a, b) => a.score - b.score || a.len - b.len || a.entry.name.localeCompare(b.entry.name, 'es'),
  );
  return scored.slice(0, limit).map((s) => s.entry);
}

export function findCatalogEntry(name: string): CatalogEntry | undefined {
  const key = normalizeName(name);
  return INDEX.find((i) => i.key === key)?.entry;
}

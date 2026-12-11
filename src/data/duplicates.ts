import type { Item } from '@/features/items/model';

/** Minúsculas, sin acentos, sin signos y con espacios colapsados. */
export function normalizeName(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Variantes de una palabra ante plurales simples: tomate/tomates, limón/limones. */
function variants(word: string): Set<string> {
  const out = new Set([word]);
  if (word.length > 3 && word.endsWith('s')) out.add(word.slice(0, -1));
  if (word.length > 4 && word.endsWith('es')) out.add(word.slice(0, -2));
  return out;
}

function sameWord(a: string, b: string): boolean {
  const va = variants(a);
  for (const v of variants(b)) if (va.has(v)) return true;
  return false;
}

/** ¿Los dos nombres designan el mismo producto (ignorando acentos, mayúsculas y plural)? */
export function sameProduct(a: string, b: string): boolean {
  const wa = normalizeName(a).split(' ').filter(Boolean);
  const wb = normalizeName(b).split(' ').filter(Boolean);
  if (wa.length === 0 || wa.length !== wb.length) return false;
  return wa.every((w, i) => sameWord(w, wb[i]!));
}

/** Artículo pendiente (no borrado) que ya representa a `name`, si existe. */
export function findDuplicate<T extends Pick<Item, 'name' | 'status' | 'deleted_at'>>(
  name: string,
  items: readonly T[],
): T | undefined {
  return items.find(
    (i) => i.deleted_at === null && i.status === 'pending' && sameProduct(i.name, name),
  );
}

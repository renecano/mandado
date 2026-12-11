import { CATEGORIES, type Category, type Item } from './model';

export type Section<T extends Item = Item> = {
  key: string;
  category: Category | 'bought';
  items: T[];
};

const byName = (a: Item, b: Item) => a.name.localeCompare(b.name, 'es');

/**
 * Vista de la lista: pendientes agrupados por categoría (en el orden del súper) y,
 * al final, los comprados. Los borrados no aparecen.
 */
export function buildSections<T extends Item>(items: readonly T[]): Section<T>[] {
  const live = items.filter((i) => i.deleted_at === null);
  const sections: Section<T>[] = [];
  for (const category of CATEGORIES) {
    const group = live.filter((i) => i.status === 'pending' && i.category === category);
    if (group.length > 0) sections.push({ key: category, category, items: group.sort(byName) });
  }
  const bought = live
    .filter((i) => i.status === 'bought')
    .sort((a, b) => (b.bought_at ?? '').localeCompare(a.bought_at ?? ''));
  if (bought.length > 0) sections.push({ key: 'bought', category: 'bought', items: bought });
  return sections;
}

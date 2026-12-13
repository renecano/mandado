import type { ItemPatch } from '@/data/itemsRepo';

import type { Category, Item, Unit } from './model';

export type ItemForm = {
  name: string;
  /** Cantidad que muestra el formulario, ya interpretada. */
  quantity: number;
  /** true si la persona escribió la cantidad a mano (no solo usó − / +). */
  typedQuantity: boolean;
  unit: Unit;
  category: Category;
  note: string;
};

/** `patch`: campos que cambian por valor. `increment`: suma que se sube como delta. */
export type SavePlan = { patch: ItemPatch; increment: number | null };

const round = (x: number) => Math.round(x * 1000) / 1000;

/**
 * Compara el formulario con el artículo **como estaba al abrirlo**, no con el actual:
 * si otra persona cambió algo mientras el formulario estaba abierto, guardar no lo revierte.
 *
 * Cantidad: subirla solo con «+» es una suma (delta); escribirla, bajarla o subirla a la vez
 * que se cambia la unidad es una edición explícita (valor absoluto).
 */
export function planItemSave(opened: Item, form: ItemForm): SavePlan {
  const patch: ItemPatch = {};
  const name = form.name.trim();
  const note = form.note.trim() || null;
  if (name !== opened.name) patch.name = name;
  if (form.unit !== opened.unit) patch.unit = form.unit;
  if (form.category !== opened.category) patch.category = form.category;
  if (note !== (opened.note ?? null)) patch.note = note;

  const delta = round(form.quantity - opened.quantity);
  const unitChanged = patch.unit !== undefined;
  if (!form.typedQuantity && !unitChanged && delta > 0) return { patch, increment: delta };
  if (delta !== 0) patch.quantity = form.quantity;
  return { patch, increment: null };
}

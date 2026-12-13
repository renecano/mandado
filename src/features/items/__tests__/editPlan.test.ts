import { type ItemForm, planItemSave } from '../editPlan';
import type { Item } from '../model';

const opened = {
  id: 'i1',
  name: 'Leche',
  quantity: 2,
  unit: 'pieza',
  category: 'lacteos_huevo',
  note: null,
} as Item;

const form = (over: Partial<ItemForm> = {}): ItemForm => ({
  name: 'Leche',
  quantity: 2,
  typedQuantity: false,
  unit: 'pieza',
  category: 'lacteos_huevo',
  note: '',
  ...over,
});

describe('planItemSave', () => {
  it('sin cambios no guarda nada', () => {
    expect(planItemSave(opened, form())).toEqual({ patch: {}, increment: null });
  });

  it('subir con «+» es una suma', () => {
    expect(planItemSave(opened, form({ quantity: 4 }))).toEqual({ patch: {}, increment: 2 });
  });

  it('escribir la cantidad es una edición explícita', () => {
    expect(planItemSave(opened, form({ quantity: 4, typedQuantity: true }))).toEqual({
      patch: { quantity: 4 },
      increment: null,
    });
  });

  it('bajar con «−» es una edición explícita', () => {
    expect(planItemSave(opened, form({ quantity: 1 }))).toEqual({
      patch: { quantity: 1 },
      increment: null,
    });
  });

  it('subir y cambiar de unidad a la vez es una edición explícita', () => {
    expect(planItemSave(opened, form({ quantity: 3, unit: 'l' }))).toEqual({
      patch: { unit: 'l', quantity: 3 },
      increment: null,
    });
  });

  it('cambiar solo la nota no manda la cantidad (no revierte sumas ajenas)', () => {
    expect(planItemSave(opened, form({ note: ' fría ' }))).toEqual({
      patch: { note: 'fría' },
      increment: null,
    });
  });

  it('suma junto con otros cambios', () => {
    expect(planItemSave(opened, form({ name: 'Leche light ', quantity: 3 }))).toEqual({
      patch: { name: 'Leche light' },
      increment: 1,
    });
  });
});

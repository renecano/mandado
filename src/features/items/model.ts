export const UNITS = ['pieza', 'kg', 'g', 'l', 'ml', 'paquete', 'caja'] as const;
export type Unit = (typeof UNITS)[number];

export const CATEGORIES = [
  'frutas_verduras',
  'carnes_pescados',
  'lacteos_huevo',
  'panaderia',
  'despensa',
  'abarrotes_enlatados',
  'bebidas',
  'botanas_dulces',
  'congelados',
  'limpieza',
  'higiene_farmacia',
  'bebes_mascotas',
  'otros',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  frutas_verduras: 'Frutas y verduras',
  carnes_pescados: 'Carnes y pescados',
  lacteos_huevo: 'Lácteos y huevo',
  panaderia: 'Panadería y tortillas',
  despensa: 'Despensa',
  abarrotes_enlatados: 'Abarrotes y enlatados',
  bebidas: 'Bebidas',
  botanas_dulces: 'Botanas y dulces',
  congelados: 'Congelados',
  limpieza: 'Limpieza',
  higiene_farmacia: 'Higiene y farmacia',
  bebes_mascotas: 'Bebés y mascotas',
  otros: 'Otros',
};

export const UNIT_LABELS: Record<Unit, string> = {
  pieza: 'pza',
  kg: 'kg',
  g: 'g',
  l: 'l',
  ml: 'ml',
  paquete: 'paq',
  caja: 'caja',
};

export type ItemStatus = 'pending' | 'bought';

export type Item = {
  id: string;
  list_id: string;
  household_id: string;
  name: string;
  quantity: number;
  unit: Unit;
  category: Category;
  note: string | null;
  status: ItemStatus;
  added_by: string;
  bought_by: string | null;
  bought_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export function isUnit(v: string): v is Unit {
  return (UNITS as readonly string[]).includes(v);
}

export function isCategory(v: string): v is Category {
  return (CATEGORIES as readonly string[]).includes(v);
}

import type { IconName } from '@/components/iconPaths';

import type { Category } from './model';

/** Ícono y color de cada pasillo: [ícono, color en claro, color en oscuro]. */
const LOOK: Record<Category, [IconName, string, string]> = {
  frutas_verduras: ['carrot', '#3B7D23', '#93CF78'],
  carnes_pescados: ['beef', '#B83A2E', '#F09A8E'],
  lacteos_huevo: ['milk', '#2F6FB0', '#93C0EE'],
  panaderia: ['croissant', '#A05E14', '#E6B273'],
  despensa: ['wheat', '#80620C', '#DCC16A'],
  abarrotes_enlatados: ['soup', '#96481D', '#E8A680'],
  bebidas: ['cup-soda', '#1A7480', '#7CCBD5'],
  botanas_dulces: ['candy', '#BD2B74', '#F096C1'],
  congelados: ['snowflake', '#35759F', '#92C8EA'],
  limpieza: ['spray-can', '#555ABD', '#AFB3F4'],
  higiene_farmacia: ['pill', '#873C9D', '#D5A2E4'],
  bebes_mascotas: ['paw-print', '#91502C', '#DDAB8D'],
  otros: ['shopping-basket', '#5A6860', '#A9B6AD'],
};

export const categoryIcon = (category: Category): IconName => LOOK[category][0];
export const categoryColor = (category: Category, dark: boolean): string =>
  LOOK[category][dark ? 2 : 1];

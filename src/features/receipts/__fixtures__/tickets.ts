import type { Row } from '../model';

/**
 * Filas de ejemplo para PRUEBAS UNITARIAS. Son inventadas a partir del formato típico de un
 * ticket: NO son la evaluación del lector (esa usa fotos reales; ver docs/EVALUACION_TICKETS.md).
 */
export const rows = (...texts: string[]): Row[] =>
  texts.map((text, i) => ({ text, top: i * 30, height: 20 }));

export const WALMART = rows(
  'WAL MART SUPERCENTER',
  'NUEVA WAL MART DE MEXICO S DE RL DE CV',
  'SUC TOLUCA',
  'FECHA 14/12/2026 18:32',
  'LECHE LALA ENTERA 1L 7501020 27.50',
  'HUEVO SAN JUAN 18 PZ 52.00 A',
  'PLATANO',
  '1.250 KG x 24.90 31.13',
  'SUBTOTAL 110.63',
  'IVA 0.00',
  'TOTAL 110.63',
  'EFECTIVO 200.00',
  'CAMBIO 89.37',
  'ARTICULOS VENDIDOS 3',
);

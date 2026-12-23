import { localDate } from '@/features/stores/model';

/**
 * Ticket INVENTADO. La demo no tiene cámara ni el OCR de Android (ML Kit): se parte del texto que
 * daría el OCR, y de ahí en adelante corre el lector real (tienda, fecha, renglones y
 * emparejamiento con lo pendiente).
 */
export function sampleTicket(): string {
  const [year, month, day] = localDate().split('-');
  return [
    'BODEGA AURRERA',
    'SUC TOLUCA CENTRO',
    `FECHA ${day}/${month}/${year} 18:32`,
    'QUESO OAXACA 1 KG          94.50',
    'PAPEL HIGIENICO 24 PZ     139.00',
    'LECHE ENTERA 1L            27.50',
    'JABON DE BARRA             18.90',
    'SUBTOTAL                  279.90',
    'IVA                         0.00',
    'TOTAL                     279.90',
    'EFECTIVO                  300.00',
    'CAMBIO                     20.10',
  ].join('\n');
}

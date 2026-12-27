import { ask } from '../../src/lib/webDialog';
import { sampleTicket } from '../../src/demo/sampleTicket';

import type { OcrResult, ScanResult } from './types';

export type * from './types';

export const isTicketScanAvailable = () => true;

export async function recognizeText(_uri: string): Promise<OcrResult> {
  return { text: sampleTicket(), width: 0, height: 0, blocks: [] };
}

/** En lugar de la cámara, enseña el ticket de ejemplo que se va a leer. */
export async function scanDocument(): Promise<ScanResult> {
  const choice = await ask('Ticket de ejemplo', {
    message: 'La demo no usa tu cámara. Se leerá este ticket inventado:',
    ticket: sampleTicket(),
    choices: [{ text: 'Cancelar', style: 'cancel' }, { text: 'Leer ticket' }],
  });
  return choice === 1
    ? { cancelled: false, pages: ['demo:ticket'] }
    : { cancelled: true, pages: [] };
}

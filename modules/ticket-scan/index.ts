import { Platform } from 'react-native';
import { requireNativeModule } from 'expo';

import type { OcrResult, ScanResult } from './types';

export type * from './types';

type NativeTicketScan = {
  recognizeText(uri: string): Promise<OcrResult>;
  scanDocument(maxPages: number): Promise<ScanResult>;
};

let native: NativeTicketScan | null | undefined;

function load(): NativeTicketScan | null {
  if (native === undefined) {
    // Solo Android implementa el módulo; en otra plataforma no hay lectura de tickets.
    native = Platform.OS === 'android' ? requireNativeModule<NativeTicketScan>('TicketScan') : null;
  }
  return native;
}

/** ¿Este build trae el lector de tickets? (No en iOS, ni en un build anterior al módulo.) */
export function isTicketScanAvailable(): boolean {
  try {
    return load() !== null;
  } catch {
    return false;
  }
}

function need(): NativeTicketScan {
  const module = load();
  if (!module) throw new Error('El lector de tickets no está disponible en este dispositivo.');
  return module;
}

/** OCR en el dispositivo. `uri` es una ruta `file://` o `content://`. */
export function recognizeText(uri: string): Promise<OcrResult> {
  return need().recognizeText(uri);
}

/** Abre el escáner de documentos de Google (necesita Google Play services). */
export function scanDocument(maxPages = 3): Promise<ScanResult> {
  return need().scanDocument(maxPages);
}

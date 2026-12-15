import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';

import { recognizeText, scanDocument } from '../../../modules/ticket-scan';
import type { ScanDeps } from './scan';

/** Páginas que se leen de un mismo ticket (los largos se escanean en varias). */
export const MAX_PAGES = 3;

/** Escáner de documentos de Google: cámara con recorte automático. */
export async function captureWithScanner(): Promise<string[]> {
  const result = await scanDocument(MAX_PAGES);
  return result.cancelled ? [] : result.pages;
}

/** Foto(s) de la galería. El selector de fotos de Android no pide permisos. */
export async function pickFromGallery(): Promise<string[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: MAX_PAGES,
    quality: 1,
    exif: false,
  });
  return result.canceled ? [] : result.assets.map((a) => a.uri);
}

/** OCR en el dispositivo y borrado del archivo temporal: lo que `readTicket` necesita. */
export const deviceScanDeps: ScanDeps = {
  recognize: recognizeText,
  discard: (uri) => {
    const file = new File(uri);
    if (file.exists) file.delete();
  },
};

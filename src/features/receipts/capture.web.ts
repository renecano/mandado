import { recognizeText } from '../../../modules/ticket-scan';
import type { ScanDeps } from './scan';

export const MAX_PAGES = 3;

/** Abre la cámara o las fotos del teléfono con el selector del navegador. */
function choose(camera: boolean): Promise<string[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (camera) input.capture = 'environment';
    else input.multiple = true;
    input.style.display = 'none';
    const finish = () => {
      input.remove();
      resolve([...(input.files ?? [])].slice(0, MAX_PAGES).map((f) => URL.createObjectURL(f)));
    };
    input.onchange = finish;
    input.oncancel = finish;
    // Safari ignora el clic si el campo no está en la página.
    document.body.append(input);
    input.click();
  });
}

export const captureWithScanner = () => choose(true);
export const pickFromGallery = () => choose(false);

export const deviceScanDeps: ScanDeps = {
  recognize: recognizeText,
  discard: (uri) => URL.revokeObjectURL(uri),
};

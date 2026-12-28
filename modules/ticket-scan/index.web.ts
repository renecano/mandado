import type { Frame, OcrResult } from './types';

export type * from './types';

type Box = { x0: number; y0: number; x1: number; y1: number };

/** El texto pequeño de un ticket necesita resolución; más que esto solo hace esperar. */
const LONG_SIDE = 2400;
const frame = (b: Box): Frame => ({ left: b.x0, top: b.y0, right: b.x1, bottom: b.y1 });

export const isTicketScanAvailable = () => typeof WebAssembly === 'object';

/** A un tamaño manejable, derecha (EXIF) y en grises. */
async function prepare(uri: string): Promise<HTMLCanvasElement> {
  const blob = await (await fetch(uri)).blob();
  const image = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const scale = Math.min(2, LONG_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const d = pixels.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = d[i + 1] = d[i + 2] = d[i]! * 0.3 + d[i + 1]! * 0.59 + d[i + 2]! * 0.11;
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

/** OCR dentro del navegador (Tesseract, en español). La foto no sale del teléfono. */
export async function recognizeText(uri: string): Promise<OcrResult> {
  const canvas = await prepare(uri);
  const { createWorker, PSM } = await import('tesseract.js');
  // Archivos propios (scripts/build-pwa.ts), no de un CDN.
  const worker = await createWorker('spa', 1, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr',
    langPath: '/ocr',
    workerBlobURL: false,
  });
  try {
    // Una columna con letra de varios tamaños: así es un ticket.
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_COLUMN });
    const { data } = await worker.recognize(canvas, {}, { blocks: true, text: true });
    return {
      text: data.text,
      width: canvas.width,
      height: canvas.height,
      blocks: (data.blocks ?? []).map((block) => ({
        text: block.text,
        frame: frame(block.bbox),
        lines: block.paragraphs
          .flatMap((p) => p.lines)
          .map((line) => ({
            text: line.text.trim(),
            frame: frame(line.bbox),
            confidence: line.confidence / 100,
            angle: 0,
            elements: line.words.map((w) => ({
              text: w.text,
              frame: frame(w.bbox),
              confidence: w.confidence / 100,
            })),
          })),
      })),
    };
  } finally {
    await worker.terminate();
  }
}

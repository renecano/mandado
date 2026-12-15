/** Caja de un texto, en píxeles de la imagen que se reconoció. */
export type Frame = { left: number; top: number; right: number; bottom: number };

export type OcrElement = { text: string; frame: Frame | null; confidence: number };

export type OcrLine = {
  text: string;
  frame: Frame | null;
  confidence: number;
  angle: number;
  elements: OcrElement[];
};

export type OcrBlock = { text: string; frame: Frame | null; lines: OcrLine[] };

export type OcrResult = {
  text: string;
  /** Tamaño de la imagen tal como la vio el reconocedor (ya con su orientación). */
  width: number;
  height: number;
  blocks: OcrBlock[];
};

export type ScanResult = {
  /** La persona cerró el escáner sin escanear nada. */
  cancelled: boolean;
  /** Rutas `file://` de las páginas recortadas (JPEG). Hay que borrarlas al terminar. */
  pages: string[];
};

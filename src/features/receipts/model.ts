/** Un renglón de ticket ya interpretado. Los importes están en pesos (MXN). */
export type ParsedLine = {
  /** Texto tal como salió del OCR (la fila completa). */
  raw: string;
  /** Descripción limpia: sin código de barras, cantidad ni marcas de impuesto. */
  description: string;
  quantity: number;
  /** Precio por unidad, si el ticket lo imprime. */
  unitPrice: number | null;
  /** Lo que se pagó por el renglón. */
  total: number;
};

export type ParsedReceipt = {
  /** `slug` del catálogo (`costco`, `walmart`…), o la clave de una tienda propia; null si no se reconoció. */
  storeKey: string | null;
  /** Primer renglón con letras del encabezado, para sugerir el nombre si la tienda no se reconoce. */
  storeGuess: string | null;
  /** `YYYY-MM-DD` o null. */
  date: string | null;
  total: number | null;
  lines: ParsedLine[];
};

/** Una fila de texto ya armada a partir de las cajas del OCR (izquierda a derecha). */
export type Row = { text: string; top: number; height: number };

export const EMPTY_RECEIPT: ParsedReceipt = {
  storeKey: null,
  storeGuess: null,
  date: null,
  total: null,
  lines: [],
};

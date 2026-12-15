import type { LineMatch, PendingItem } from './match';
import type { ParsedLine, ParsedReceipt } from './model';
import { normalizeName, similarity } from './text';
import { tokens } from './match';

/**
 * Evaluación del lector de tickets contra fotos REALES etiquetadas a mano.
 * Aquí solo está la aritmética de las métricas (con pruebas); el script `scripts/eval-tickets.ts`
 * la corre sobre los archivos de `eval/tickets/`.
 */
export type LabeledLine = {
  description: string;
  total: number;
  /** Nombre del artículo pendiente que corresponde a este renglón, si había uno. */
  item: string | null;
};

export type TicketLabel = {
  id: string;
  /** Clave de la cadena (`costco`…) o null si es una tienda fuera del catálogo. */
  chain: string | null;
  date: string | null;
  total: number | null;
  lines: LabeledLine[];
  /** Lista de pendientes con la que se probó el emparejamiento. */
  pending: string[];
};

export type Prediction = { receipt: ParsedReceipt; matches: LineMatch[] };
export type Predictor = (ticket: TicketLabel, pending: PendingItem[]) => Prediction;

/** Parecido entre dos descripciones: palabras en común o letras en común, lo que sea mayor. */
export function descriptionSimilarity(a: string, b: string): number {
  const ta = new Set(tokens(a));
  const tb = new Set(tokens(b));
  let overlap = 0;
  for (const t of ta) if (tb.has(t)) overlap++;
  const dice = ta.size + tb.size === 0 ? 0 : (2 * overlap) / (ta.size + tb.size);
  return Math.max(dice, similarity(normalizeName(a), normalizeName(b)));
}

export const ALIGN_MIN = 0.6;

/** Alinea renglones predichos con los etiquetados por descripción (uno a uno, de mejor a peor). */
export function alignLines(
  predicted: readonly ParsedLine[],
  labeled: readonly LabeledLine[],
): { predicted: number; labeled: number; similarity: number }[] {
  const pairs: { predicted: number; labeled: number; similarity: number }[] = [];
  predicted.forEach((p, i) =>
    labeled.forEach((l, j) => {
      const s = descriptionSimilarity(p.description, l.description);
      if (s >= ALIGN_MIN) pairs.push({ predicted: i, labeled: j, similarity: s });
    }),
  );
  pairs.sort((a, b) => b.similarity - a.similarity);
  const usedP = new Set<number>();
  const usedL = new Set<number>();
  return pairs.filter((p) => {
    if (usedP.has(p.predicted) || usedL.has(p.labeled)) return false;
    usedP.add(p.predicted);
    usedL.add(p.labeled);
    return true;
  });
}

export type Counts = {
  tickets: number;
  storeCorrect: number;
  storeKnown: number; // etiquetados con cadena del catálogo
  storeWrong: number; // detectó otra cadena (peor que no detectar)
  dateCorrect: number;
  totalCorrect: number;
  predictedLines: number;
  labeledLines: number;
  /** Renglones alineados Y con el importe exacto: cuentan como acertados. */
  correctLines: number;
  /** Renglones alineados por descripción (con o sin importe correcto). */
  alignedLines: number;
  absPriceError: number;
  matchLabeled: number; // renglones etiquetados con artículo
  matchCorrect: number; // emparejados con el artículo correcto
  matchPredicted: number; // emparejamientos que propuso
};

const zero = (): Counts => ({
  tickets: 0,
  storeCorrect: 0,
  storeKnown: 0,
  storeWrong: 0,
  dateCorrect: 0,
  totalCorrect: 0,
  predictedLines: 0,
  labeledLines: 0,
  correctLines: 0,
  alignedLines: 0,
  absPriceError: 0,
  matchLabeled: 0,
  matchCorrect: 0,
  matchPredicted: 0,
});

const cents = (n: number) => Math.round(n * 100);

export function scoreTicket(label: TicketLabel, prediction: Prediction): Counts {
  const c = zero();
  const { receipt, matches } = prediction;
  c.tickets = 1;
  if (label.chain !== null) c.storeKnown = 1;
  if (receipt.storeKey === label.chain) c.storeCorrect = 1;
  else if (receipt.storeKey !== null) c.storeWrong = 1;
  if (receipt.date === label.date) c.dateCorrect = 1;
  if (
    label.total !== null &&
    receipt.total !== null &&
    cents(receipt.total) === cents(label.total)
  ) {
    c.totalCorrect = 1;
  } else if (label.total === null && receipt.total === null) c.totalCorrect = 1;

  c.predictedLines = receipt.lines.length;
  c.labeledLines = label.lines.length;
  const aligned = alignLines(receipt.lines, label.lines);
  c.alignedLines = aligned.length;
  const labelOf = new Map<number, number>(); // índice predicho → etiquetado
  for (const pair of aligned) {
    const p = receipt.lines[pair.predicted]!;
    const l = label.lines[pair.labeled]!;
    labelOf.set(pair.predicted, pair.labeled);
    c.absPriceError += Math.abs(p.total - l.total);
    if (cents(p.total) === cents(l.total)) c.correctLines++;
  }

  c.matchLabeled = label.lines.filter((l) => l.item !== null).length;
  c.matchPredicted = matches.length;
  const pending = new Map(label.pending.map((name) => [name, normalizeName(name)]));
  for (const m of matches) {
    const labeledIndex = labelOf.get(m.lineIndex);
    const expected = labeledIndex === undefined ? null : (label.lines[labeledIndex]?.item ?? null);
    if (expected === null) continue;
    const predictedName =
      [...pending.entries()].find(([, key]) => key === m.itemId)?.[0] ?? m.itemId;
    if (normalizeName(predictedName) === normalizeName(expected)) c.matchCorrect++;
  }
  return c;
}

export function addCounts(a: Counts, b: Counts): Counts {
  const out = zero();
  for (const key of Object.keys(out) as (keyof Counts)[]) out[key] = a[key] + b[key];
  return out;
}

const ratio = (n: number, d: number) => (d === 0 ? null : n / d);

export type Metrics = {
  tickets: number;
  storeDetected: number | null; // % de tiendas del catálogo detectadas bien
  storeWrong: number;
  date: number | null;
  total: number | null;
  linePrecision: number | null;
  lineRecall: number | null;
  meanAbsPriceError: number | null; // en pesos, sobre renglones alineados
  matchRecall: number | null; // % de renglones con artículo que se emparejaron bien
  matchPrecision: number | null; // % de emparejamientos propuestos que eran correctos
};

export function metrics(c: Counts): Metrics {
  return {
    tickets: c.tickets,
    storeDetected: ratio(c.storeCorrect, c.tickets),
    storeWrong: c.storeWrong,
    date: ratio(c.dateCorrect, c.tickets),
    total: ratio(c.totalCorrect, c.tickets),
    linePrecision: ratio(c.correctLines, c.predictedLines),
    lineRecall: ratio(c.correctLines, c.labeledLines),
    meanAbsPriceError: ratio(c.absPriceError, c.alignedLines),
    matchRecall: ratio(c.matchCorrect, c.matchLabeled),
    matchPrecision: ratio(c.matchCorrect, c.matchPredicted),
  };
}

/** Corre un lector sobre todos los tickets y agrupa por cadena. */
export function evaluate(
  tickets: readonly TicketLabel[],
  predict: Predictor,
): { overall: Metrics; byChain: Record<string, Metrics> } {
  const groups = new Map<string, Counts>();
  let overall = zero();
  for (const ticket of tickets) {
    const pending = ticket.pending.map((name) => ({ id: normalizeName(name), name }));
    const counts = scoreTicket(ticket, predict(ticket, pending));
    overall = addCounts(overall, counts);
    const key = ticket.chain ?? 'otra';
    groups.set(key, addCounts(groups.get(key) ?? zero(), counts));
  }
  return {
    overall: metrics(overall),
    byChain: Object.fromEntries([...groups.entries()].map(([k, v]) => [k, metrics(v)])),
  };
}

export const ACTIVITY_KINDS = [
  'item_added',
  'item_bought',
  'item_deleted',
  'item_restored',
  'comment_added',
  'store_trip',
  'receipt_added',
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

type Entry = {
  kind: ActivityKind;
  actor_name: string | null;
  item_name: string | null;
  store_name: string | null;
};

const VERB: Record<ActivityKind, string> = {
  item_added: 'agregó',
  item_bought: 'compró',
  item_deleted: 'borró',
  item_restored: 'recuperó',
  comment_added: 'comentó en',
  store_trip: 'va a',
  receipt_added: 'registró un ticket de',
};

/** "Ana agregó Leche", "Beto va a Costco". Sin nombre (cuenta eliminada) dice "Alguien". */
export function describeActivity(entry: Entry): string {
  const who = entry.actor_name?.trim() || 'Alguien';
  const what =
    entry.kind === 'store_trip' || entry.kind === 'receipt_added'
      ? entry.store_name
      : entry.item_name;
  if (entry.kind === 'receipt_added' && !what?.trim()) return `${who} registró un ticket`;
  return `${who} ${VERB[entry.kind]} ${what?.trim() || '…'}`;
}

const MINUTE = 60_000;

/** "ahora", "hace 5 min", "hace 3 h", "ayer 18:30", "lun 14 dic". */
export function activityTime(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  const diff = now.getTime() - at.getTime();
  if (diff < MINUTE) return 'ahora';
  if (diff < 60 * MINUTE) return `hace ${Math.floor(diff / MINUTE)} min`;
  if (isSameDay(at, now)) return `hace ${Math.floor(diff / (60 * MINUTE))} h`;
  const hhmm = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(at, yesterday)) return `ayer ${hhmm}`;
  const days = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const months = [
    'ene',
    'feb',
    'mar',
    'abr',
    'may',
    'jun',
    'jul',
    'ago',
    'sep',
    'oct',
    'nov',
    'dic',
  ];
  return `${days[at.getDay()]} ${at.getDate()} ${months[at.getMonth()]}`;
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

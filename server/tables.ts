/** Lo que baja a cada teléfono; las mismas tablas que `powersync/sync-streams.yaml` (hay prueba). */
export const SYNCED_TABLES = [
  'profiles',
  'households',
  'household_members',
  'lists',
  'items',
  'stores',
  'item_stores',
  'store_trips',
  'notification_prefs',
  'item_comments',
  'activity_log',
  'receipts',
  'receipt_lines',
  'purchases',
  'restock_dismissals',
] as const;

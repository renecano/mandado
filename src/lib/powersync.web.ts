import { PowerSyncDatabase, WASQLiteVFS } from '@powersync/web';

import { AppSchema } from '@/data/schema';

/**
 * SQLite de verdad (WebAssembly) guardado en el teléfono: la lista abre sin señal. OPFS es lo que
 * funciona bien en Safari; el worker lo copia scripts/build-pwa.ts.
 */
export const powersync = new PowerSyncDatabase({
  schema: AppSchema,
  database: {
    dbFilename: 'mandado.db',
    vfs: WASQLiteVFS.OPFSCoopSyncVFS,
    enableMultiTabs: false,
    worker: '/powersync/worker.js',
  },
});

import '@/demo/network';

import { PowerSyncDatabase, WASQLiteVFS } from '@powersync/web';

import { AppSchema } from '@/data/schema';
import { phone } from '@/demo/bridge';

/**
 * SQLite de verdad (WebAssembly) en un worker propio de cada teléfono, en memoria: al recargar, la
 * demo empieza de cero. El worker lo copia scripts/build-demo.ts.
 */
export const powersync = new PowerSyncDatabase({
  schema: AppSchema,
  database: {
    dbFilename: `mandado-${phone}.db`,
    vfs: WASQLiteVFS.InMemoryVfs,
    enableMultiTabs: false,
    worker: '/powersync/worker.js',
  },
});

import { PowerSyncDatabase } from '@powersync/react-native';

import { AppSchema } from '@/data/schema';

/** Una sola instancia por archivo de base de datos. */
export const powersync = new PowerSyncDatabase({
  schema: AppSchema,
  database: { dbFilename: 'mandado.db' },
});

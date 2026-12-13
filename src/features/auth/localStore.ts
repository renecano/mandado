import { powersync } from '@/lib/powersync';

import type { LocalStore } from './session';

export const localStore: LocalStore = {
  pendingCount: async () => (await powersync.getUploadQueueStats()).count,
  wipe: () => powersync.disconnectAndClear(),
};

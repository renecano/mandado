import { type SyncOptions, SyncStreamConnectionMethod } from '@powersync/common';

/** Los servidores web (demo y app) solo hablan HTTP; se reintenta pronto para que volver a tener señal se note. */
export const SYNC_OPTIONS: SyncOptions = {
  connectionMethod: SyncStreamConnectionMethod.HTTP,
  retryDelayMs: 1000,
};

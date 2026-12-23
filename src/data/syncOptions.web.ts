import { type SyncOptions, SyncStreamConnectionMethod } from '@powersync/common';

/** El servidor de la demo solo habla HTTP; se reintenta pronto para que quitar el modo avión se note. */
export const SYNC_OPTIONS: SyncOptions = {
  connectionMethod: SyncStreamConnectionMethod.HTTP,
  retryDelayMs: 1000,
};

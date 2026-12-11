export type SyncIndicator = {
  level: 'ok' | 'syncing' | 'offline' | 'error';
  /** Texto breve para el indicador (es-MX). */
  label: string;
  pending: number;
};

type Input = {
  connected: boolean;
  uploading: boolean;
  downloading: boolean;
  hasSynced: boolean | undefined;
  hasError: boolean;
  pending: number;
};

const plural = (n: number) => (n === 1 ? '1 cambio pendiente' : `${n} cambios pendientes`);

/** Reduce el estado de PowerSync a lo que la persona necesita saber. */
export function deriveSyncIndicator(s: Input): SyncIndicator {
  const { pending } = s;
  if (!s.connected) {
    return {
      level: 'offline',
      label: pending > 0 ? `Sin conexión · ${plural(pending)}` : 'Sin conexión',
      pending,
    };
  }
  if (s.hasError && pending > 0) {
    return { level: 'error', label: `Error al subir · ${plural(pending)}`, pending };
  }
  if (s.uploading || pending > 0) {
    return { level: 'syncing', label: `Subiendo · ${plural(pending)}`, pending };
  }
  if (s.hasSynced === false || s.downloading) {
    return { level: 'syncing', label: 'Sincronizando…', pending };
  }
  return { level: 'ok', label: 'Conectado · al día', pending };
}

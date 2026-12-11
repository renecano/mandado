import type { Authenticator } from '@powersync/common';

import { createUploader } from '@/data/upload';

import { powersync } from './powersync';
import { supabase } from './supabase';

export const POWERSYNC_URL = process.env.EXPO_PUBLIC_POWERSYNC_URL ?? '';

/** Entrega el JWT vigente de Supabase; PowerSync lo valida con la llave pública de Supabase. */
export const authenticator: Authenticator = {
  async resolveCredentials() {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error('Sin sesión: no se puede sincronizar');
    return token;
  },
};

const uploader = createUploader(supabase, (d) => {
  // Un cambio rechazado por el servidor (RLS, regla de negocio) no debe bloquear la cola.
  console.warn(`[sync] cambio descartado en ${d.entry.table}/${d.entry.id}: ${d.reason}`);
});

export async function connectSync(): Promise<void> {
  if (!POWERSYNC_URL) return;
  await powersync.connect({
    powerSyncEndpoint: POWERSYNC_URL,
    authenticator,
    upload: uploader,
  });
}

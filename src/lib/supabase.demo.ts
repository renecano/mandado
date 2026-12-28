import '@/demo/network';

import { createClient } from '@supabase/supabase-js';

import { bridge, phone } from '@/demo/bridge';

import { DEMO_ORIGIN } from '../../demo/server/protocol';

export const isSupabaseConfigured = true;

// Cada teléfono arranca con su sesión iniciada; después de cerrarla se comporta como en la app.
const STORAGE_KEY = 'mandado-demo';
const values = new Map<string, string>();
let started = false;

const storage = {
  async getItem(key: string): Promise<string | null> {
    if (key === STORAGE_KEY && !started) {
      started = true;
      values.set(key, JSON.stringify(await bridge.session(phone)));
    }
    return values.get(key) ?? null;
  },
  async setItem(key: string, value: string) {
    values.set(key, value);
  },
  async removeItem(key: string) {
    values.delete(key);
  },
};

export const supabase = createClient(DEMO_ORIGIN, 'demo', {
  auth: {
    storage,
    storageKey: STORAGE_KEY,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

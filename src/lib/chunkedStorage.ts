/**
 * Adaptador de almacenamiento para Supabase Auth sobre un almacén clave-valor con
 * límite de tamaño por valor (expo-secure-store). Las sesiones con JWT pueden superar
 * ese límite, así que el valor se parte en trozos.
 */
export type KeyValueStore = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};

export const CHUNK_SIZE = 1800;

export function createChunkedStorage(store: KeyValueStore, chunkSize = CHUNK_SIZE) {
  const countKey = (key: string) => `${key}.n`;
  const chunkKey = (key: string, i: number) => `${key}.${i}`;

  async function removeItem(key: string): Promise<void> {
    const raw = await store.getItemAsync(countKey(key));
    const count = raw ? Number.parseInt(raw, 10) : 0;
    for (let i = 0; i < count; i++) await store.deleteItemAsync(chunkKey(key, i));
    await store.deleteItemAsync(countKey(key));
  }

  return {
    async getItem(key: string): Promise<string | null> {
      const raw = await store.getItemAsync(countKey(key));
      if (!raw) return null;
      const count = Number.parseInt(raw, 10);
      const parts: string[] = [];
      for (let i = 0; i < count; i++) {
        const part = await store.getItemAsync(chunkKey(key, i));
        if (part === null) return null; // almacenamiento corrupto: tratar como sin sesión
        parts.push(part);
      }
      return parts.join('');
    },
    async setItem(key: string, value: string): Promise<void> {
      await removeItem(key);
      const count = Math.max(1, Math.ceil(value.length / chunkSize));
      for (let i = 0; i < count; i++) {
        await store.setItemAsync(chunkKey(key, i), value.slice(i * chunkSize, (i + 1) * chunkSize));
      }
      await store.setItemAsync(countKey(key), String(count));
    },
    removeItem,
  };
}

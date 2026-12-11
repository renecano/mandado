import { createChunkedStorage, type KeyValueStore } from '../chunkedStorage';

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItemAsync: async (k) => data.get(k) ?? null,
    setItemAsync: async (k, v) => void data.set(k, v),
    deleteItemAsync: async (k) => void data.delete(k),
  };
}

describe('chunkedStorage', () => {
  it('guarda y recupera un valor corto', async () => {
    const storage = createChunkedStorage(memoryStore());
    await storage.setItem('s', 'hola');
    expect(await storage.getItem('s')).toBe('hola');
  });

  it('parte valores largos en trozos y los reensambla', async () => {
    const store = memoryStore();
    const storage = createChunkedStorage(store, 10);
    const value = 'x'.repeat(95) + 'ñ✓';
    await storage.setItem('s', value);
    expect(store.data.get('s.n')).toBe('10');
    expect(Math.max(...[...store.data.values()].map((v) => v.length))).toBeLessThanOrEqual(10);
    expect(await storage.getItem('s')).toBe(value);
  });

  it('al sobrescribir con un valor más corto no deja trozos huérfanos', async () => {
    const store = memoryStore();
    const storage = createChunkedStorage(store, 5);
    await storage.setItem('s', 'a'.repeat(50));
    await storage.setItem('s', 'b');
    expect([...store.data.keys()].sort()).toEqual(['s.0', 's.n']);
    expect(await storage.getItem('s')).toBe('b');
  });

  it('removeItem borra todo', async () => {
    const store = memoryStore();
    const storage = createChunkedStorage(store, 5);
    await storage.setItem('s', 'a'.repeat(50));
    await storage.removeItem('s');
    expect(store.data.size).toBe(0);
    expect(await storage.getItem('s')).toBeNull();
  });

  it('devuelve null si falta un trozo (almacenamiento corrupto)', async () => {
    const store = memoryStore();
    const storage = createChunkedStorage(store, 5);
    await storage.setItem('s', 'a'.repeat(20));
    store.data.delete('s.2');
    expect(await storage.getItem('s')).toBeNull();
  });

  it('un valor vacío se guarda y se recupera', async () => {
    const storage = createChunkedStorage(memoryStore());
    await storage.setItem('s', '');
    expect(await storage.getItem('s')).toBe('');
  });
});

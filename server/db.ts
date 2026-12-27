import type { Pool } from 'pg';

/** Lo que el servidor necesita de Postgres. PGlite (demo y pruebas) ya tiene esta forma. */
export type Tx = {
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  /** Una o varias sentencias, sin parámetros. */
  exec(sql: string): Promise<unknown>;
};
export type Db = Tx & { transaction<T>(task: (tx: Tx) => Promise<T>): Promise<T> };

export function fromPool(pool: Pool): Db {
  return {
    query: async <T>(sql: string, params?: unknown[]) => {
      const { rows } = await pool.query(sql, params);
      return { rows: rows as T[] };
    },
    exec: (sql) => pool.query(sql),
    async transaction(task) {
      const client = await pool.connect();
      let broken: Error | undefined;
      try {
        await client.query('begin');
        const result = await task({
          query: async <T>(sql: string, params?: unknown[]) => {
            const { rows } = await client.query(sql, params);
            return { rows: rows as T[] };
          },
          exec: (sql) => client.query(sql),
        });
        await client.query('commit');
        return result;
      } catch (e) {
        // Si ni el rollback pasa, la conexión no se reutiliza.
        await client.query('rollback').catch((error: Error) => (broken = error));
        throw e;
      } finally {
        client.release(broken);
      }
    },
  };
}

import type { PGlite, Transaction } from '@electric-sql/pglite';

/**
 * El trozo de PostgREST que usa la app: insertar o mezclar (`upsert`), actualizar y borrar por
 * `id`, y llamar funciones. Cada petición corre como `authenticated` con el usuario del token, así
 * que RLS, permisos por columna y triggers son los de las migraciones, no una imitación.
 */
export type RestRequest = {
  method: string;
  /** Lo que va después de `/rest/v1/`, con su query. */
  path: string;
  prefer: string;
  body: unknown;
  userId: string | null;
};
export type RestResponse = { status: number; body: unknown };

const ident = (name: string) => `"${name.replaceAll('"', '""')}"`;

function literal(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return `'${text.replaceAll("'", "''")}'`;
}

/** Corre `task` en una transacción con el rol y los claims que pondría Supabase. */
export function asUser<T>(
  db: PGlite,
  userId: string | null,
  task: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    const claims = JSON.stringify(userId ? { sub: userId, role: 'authenticated' } : {});
    await tx.exec(
      `set local role ${userId ? 'authenticated' : 'anon'};
       select set_config('request.jwt.claims', ${literal(claims)}, true);`,
    );
    return task(tx);
  });
}

function filterById(query: URLSearchParams): string {
  const id = query.get('id');
  if (!id?.startsWith('eq.')) throw new Error('solo se admite el filtro id=eq.…');
  return `id = ${literal(id.slice(3))}`;
}

function writeSql(req: RestRequest, table: string, query: URLSearchParams): string {
  if (req.method === 'DELETE')
    return `delete from public.${ident(table)} where ${filterById(query)}`;
  const row = req.body as Record<string, unknown>;
  const columns = Object.keys(row);
  if (req.method === 'PATCH') {
    const sets = columns.map((c) => `${ident(c)} = ${literal(row[c])}`).join(', ');
    return `update public.${ident(table)} set ${sets} where ${filterById(query)}`;
  }
  const merge = req.prefer.includes('resolution=merge-duplicates');
  const conflict = merge
    ? `do update set ${columns.map((c) => `${ident(c)} = excluded.${ident(c)}`).join(', ')}`
    : 'do nothing';
  return `insert into public.${ident(table)} (${columns.map(ident).join(', ')})
    values (${columns.map((c) => literal(row[c])).join(', ')}) on conflict (id) ${conflict}`;
}

async function callFunction(tx: Transaction, name: string, args: Record<string, unknown>) {
  const { rows } = await tx.query<{ proretset: boolean; is_row: boolean; is_void: boolean }>(
    `select p.proretset, t.typtype = 'c' as is_row, t.typname = 'void' as is_void
     from pg_proc p join pg_type t on t.oid = p.prorettype
     where p.pronamespace = 'public'::regnamespace and p.proname = $1`,
    [name],
  );
  const fn = rows[0];
  if (!fn) return { status: 404, body: { code: 'PGRST202', message: `no existe ${name}` } };
  const list = Object.entries(args)
    .map(([key, value]) => `${ident(key)} => ${literal(value)}`)
    .join(', ');
  const call = `public.${ident(name)}(${list})`;
  if (fn.is_void) {
    await tx.exec(`select ${call}`);
    return { status: 204, body: null };
  }
  const result = await tx.query<{ r: unknown }>(
    fn.proretset || fn.is_row
      ? `select to_jsonb(f) as r from ${call} f`
      : `select to_jsonb(${call}) as r`,
  );
  const values = result.rows.map((r) => r.r);
  return { status: 200, body: fn.proretset ? values : (values[0] ?? null) };
}

export async function handleRest(db: PGlite, req: RestRequest): Promise<RestResponse> {
  const [path = '', search = ''] = req.path.split('?');
  try {
    return await asUser(db, req.userId, async (tx) => {
      if (path.startsWith('rpc/')) {
        return callFunction(tx, path.slice(4), (req.body ?? {}) as Record<string, unknown>);
      }
      await tx.exec(writeSql(req, path, new URLSearchParams(search)));
      return { status: req.method === 'POST' ? 201 : 204, body: null };
    });
  } catch (e) {
    const error = e as { code?: string; message?: string };
    const status = error.code === '42501' ? 403 : error.code ? 400 : 500;
    return {
      status,
      body: {
        code: error.code ?? 'XX000',
        message: error.message ?? 'error',
        details: null,
        hint: null,
      },
    };
  }
}

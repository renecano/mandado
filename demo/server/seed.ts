import type { PGlite } from '@electric-sql/pglite';

import { CATALOG } from '../../src/features/items/catalog';
import { itemStoreId } from '../../src/features/stores/model';
import { asUser } from '../../server/postgrest';
import type { PhoneId } from './protocol';

/** Familia, compras y precios INVENTADOS para la demo. */
export type SeedResult = Record<PhoneId, { id: string; email: string }>;

type SeedItem = {
  name: string;
  by: PhoneId;
  quantity?: number;
  note?: string;
  /** Tienda y último precio visto ahí. */
  prices?: Record<string, number>;
  bought?: boolean;
};

const ITEMS: SeedItem[] = [
  { name: 'Aguacate', by: 'ana', prices: { costco: 62, mercado: 55 } },
  { name: 'Jitomate', by: 'luis', quantity: 2, prices: { mercado: 24 } },
  { name: 'Pechuga de pollo', by: 'ana', quantity: 1.5, prices: { costco: 119 } },
  { name: 'Queso Oaxaca', by: 'luis', prices: { costco: 148, 'bodega-aurrera': 96 } },
  {
    name: 'Papel higiénico',
    by: 'ana',
    note: 'El paquete grande',
    prices: { costco: 289, 'bodega-aurrera': 142 },
  },
  { name: 'Café molido', by: 'luis', prices: { costco: 265 } },
  { name: 'Pan de caja', by: 'ana', bought: true },
];

/** [producto, cada cuántos días se compra, hace cuántos fue la última, precio]. */
const HISTORY: [string, number, number, number][] = [
  ['Leche', 7, 8, 27.5],
  ['Huevo', 10, 10, 58],
  ['Tortillas de maíz', 4, 4, 24],
  ['Arroz', 30, 6, 32],
];
const VISITS = 6;

const DAY_MS = 24 * 3600 * 1000;
const daysAgo = (days: number) =>
  new Date(Date.now() - days * DAY_MS).toLocaleDateString('en-CA', {
    timeZone: 'America/Mexico_City',
  });

export async function seed(db: PGlite): Promise<SeedResult> {
  const { rows } = await db.query<{ id: string; email: string }>(
    `insert into auth.users (email) values ('ana@example.test'), ('luis@example.test')
     returning id, email`,
  );
  const users: SeedResult = { ana: rows[0]!, luis: rows[1]! };
  await db.exec(`
    update public.profiles set display_name = 'Ana', avatar_color = '#0E7490'
      where id = '${users.ana.id}';
    update public.profiles set display_name = 'Luis', avatar_color = '#C2410C'
      where id = '${users.luis.id}';`);

  const stores = new Map(
    (
      await db.query<{ id: string; slug: string }>(
        'select id, slug from public.stores where slug is not null',
      )
    ).rows.map((s) => [s.slug, s.id]),
  );

  // El hogar nace como en la app: Ana lo crea, invita y Luis entra con el código.
  const { householdId, code } = await asUser(db, users.ana.id, async (tx) => {
    const home = await tx.query<{ id: string }>(
      `select public.create_household('Casa Demo', 'Súper') as id`,
    );
    const id = home.rows[0]!.id;
    const invitation = await tx.query<{ code: string }>(
      'select code from public.create_invitation($1)',
      [id],
    );
    return { householdId: id, code: invitation.rows[0]!.code };
  });
  await asUser(db, users.luis.id, (tx) => tx.query('select public.accept_invitation($1)', [code]));
  const list = await db.query<{ id: string }>(
    'select id from public.lists where household_id = $1',
    [householdId],
  );
  const listId = list.rows[0]!.id;

  for (const phone of ['ana', 'luis'] as const) {
    await asUser(db, users[phone].id, async (tx) => {
      await tx.query('select public.register_push_token($1)', [`ExponentPushToken[demo-${phone}]`]);
      for (const item of ITEMS.filter((i) => i.by === phone)) {
        const known = CATALOG.find((c) => c.name === item.name);
        const inserted = await tx.query<{ id: string }>(
          `insert into public.items (list_id, household_id, name, quantity, unit, category, note, added_by)
           values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
          [
            listId,
            householdId,
            item.name,
            item.quantity ?? 1,
            known?.unit ?? 'pieza',
            known?.category ?? 'otros',
            item.note ?? null,
            users[phone].id,
          ],
        );
        const itemId = inserted.rows[0]!.id;
        for (const [slug, price] of Object.entries(item.prices ?? {})) {
          const storeId = stores.get(slug)!;
          await tx.query(
            `insert into public.item_stores (id, item_id, store_id, household_id, price, price_date)
             values ($1, $2, $3, $4, $5, $6)`,
            [itemStoreId(itemId, storeId), itemId, storeId, householdId, price, daysAgo(9)],
          );
        }
        if (item.bought) {
          await tx.query(
            `update public.items set status = 'bought', bought_at = now(), bought_by = $2 where id = $1`,
            [itemId, users[phone].id],
          );
        }
      }
    });
  }

  await asUser(db, users.luis.id, (tx) =>
    tx.query(
      `insert into public.item_comments (item_id, household_id, body)
       select id, household_id, '¿Del de siempre o descafeinado?' from public.items where name = 'Café molido'`,
    ),
  );

  // Historial de compras: alimenta «Se te está acabando».
  for (const [name, every, last, price] of HISTORY) {
    for (let i = 0; i < VISITS; i++) {
      await db.query(
        `insert into public.purchases
           (household_id, item_key, item_name, store_id, quantity, unit_price, purchased_on, source, created_by)
         values ($1, public.item_key($2), $2, $3, 1, $4, $5, 'manual', $6)`,
        [
          householdId,
          name,
          stores.get('bodega-aurrera'),
          price,
          daysAgo(last + i * every),
          users.ana.id,
        ],
      );
    }
  }

  // Lo sembrado pasó «ayer» y no debe avisar a nadie. `replica` evita los triggers de updated_at.
  await db.exec(`
    set session_replication_role = replica;
    update public.items set created_at = created_at - interval '1 day',
      updated_at = updated_at - interval '1 day', bought_at = bought_at - interval '1 day';
    update public.activity_log set created_at = created_at - interval '1 day';
    update public.item_comments set created_at = created_at - interval '1 day';
    set session_replication_role = origin;
    delete from public.notification_outbox;`);
  return users;
}

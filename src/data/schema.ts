import { column, Schema, Table } from '@powersync/common';

/**
 * Esquema local (SQLite). Refleja las tablas de Postgres que se sincronizan.
 * PowerSync agrega la columna `id` (text). Las fechas viajan como texto ISO 8601,
 * los uuid como texto. Ver docs/DATA_MODEL.md.
 */
const profiles = new Table({
  display_name: column.text,
  avatar_color: column.text,
  created_at: column.text,
  updated_at: column.text,
});

const households = new Table({
  name: column.text,
  created_by: column.text,
  created_at: column.text,
  updated_at: column.text,
});

const household_members = new Table(
  {
    household_id: column.text,
    user_id: column.text,
    role: column.text,
    joined_at: column.text,
  },
  { indexes: { household: ['household_id'], user: ['user_id'] } },
);

const lists = new Table(
  {
    household_id: column.text,
    name: column.text,
    created_at: column.text,
    updated_at: column.text,
    deleted_at: column.text,
  },
  { indexes: { household: ['household_id'] } },
);

const items = new Table(
  {
    list_id: column.text,
    household_id: column.text,
    name: column.text,
    quantity: column.real,
    unit: column.text,
    category: column.text,
    note: column.text,
    status: column.text,
    added_by: column.text,
    bought_by: column.text,
    bought_at: column.text,
    created_at: column.text,
    updated_at: column.text,
    deleted_at: column.text,
  },
  // trackMetadata: permite marcar una operación de la cola ("sumar") con la columna
  // `_metadata`, para que la subida llame a una RPC en lugar de mandar el valor absoluto.
  { indexes: { list: ['list_id'] }, trackMetadata: true },
);

const stores = new Table(
  {
    household_id: column.text,
    slug: column.text,
    name: column.text,
    kind: column.text,
    created_by: column.text,
    created_at: column.text,
    updated_at: column.text,
    deleted_at: column.text,
  },
  { indexes: { household: ['household_id'] } },
);

const item_stores = new Table(
  {
    item_id: column.text,
    store_id: column.text,
    household_id: column.text,
    price: column.real,
    price_date: column.text,
    price_by: column.text,
    created_at: column.text,
    updated_at: column.text,
    deleted_at: column.text,
  },
  { indexes: { item: ['item_id'], store: ['store_id'], household: ['household_id'] } },
);

const store_trips = new Table(
  {
    household_id: column.text,
    store_id: column.text,
    user_id: column.text,
    created_at: column.text,
    ended_at: column.text,
  },
  { indexes: { household: ['household_id'] } },
);

// Booleanos como 0/1 (SQLite).
const notification_prefs = new Table({
  items_added: column.integer,
  store_trips: column.integer,
  comments: column.integer,
  created_at: column.text,
  updated_at: column.text,
});

const item_comments = new Table(
  {
    item_id: column.text,
    household_id: column.text,
    author_id: column.text,
    body: column.text,
    created_at: column.text,
    updated_at: column.text,
    deleted_at: column.text,
  },
  { indexes: { item: ['item_id'], household: ['household_id'] } },
);

// Solo lectura: lo escriben triggers del servidor (no está en UPLOADABLE_TABLES).
const activity_log = new Table(
  {
    household_id: column.text,
    actor_id: column.text,
    kind: column.text,
    item_id: column.text,
    item_name: column.text,
    store_id: column.text,
    store_name: column.text,
    created_at: column.text,
  },
  { indexes: { household: ['household_id'] } },
);

const receipts = new Table(
  {
    household_id: column.text,
    store_id: column.text,
    store_text: column.text,
    purchased_on: column.text,
    total: column.real,
    source: column.text,
    created_by: column.text,
    created_at: column.text,
    updated_at: column.text,
    deleted_at: column.text,
  },
  { indexes: { household: ['household_id', 'purchased_on'] } },
);

const receipt_lines = new Table(
  {
    receipt_id: column.text,
    household_id: column.text,
    position: column.integer,
    raw_text: column.text,
    description: column.text,
    quantity: column.real,
    unit_price: column.real,
    line_total: column.real,
    matched_item_id: column.text,
    created_at: column.text,
  },
  { indexes: { receipt: ['receipt_id', 'position'], household: ['household_id'] } },
);

// Solo lectura: lo escriben triggers del servidor (no está en UPLOADABLE_TABLES).
const purchases = new Table(
  {
    household_id: column.text,
    item_key: column.text,
    item_name: column.text,
    store_id: column.text,
    quantity: column.real,
    unit_price: column.real,
    purchased_on: column.text,
    source: column.text,
    receipt_id: column.text,
    created_by: column.text,
    created_at: column.text,
    deleted_at: column.text,
  },
  { indexes: { household: ['household_id', 'item_key', 'purchased_on'] } },
);

const restock_dismissals = new Table(
  {
    household_id: column.text,
    item_key: column.text,
    item_name: column.text,
    dismissed_by: column.text,
    dismissed_on: column.text,
    created_at: column.text,
  },
  { indexes: { household: ['household_id', 'item_key'] } },
);

export const AppSchema = new Schema({
  profiles,
  households,
  household_members,
  lists,
  items,
  stores,
  item_stores,
  store_trips,
  notification_prefs,
  item_comments,
  activity_log,
  receipts,
  receipt_lines,
  purchases,
  restock_dismissals,
});

/** Tablas que el cliente puede escribir y subir (el resto es solo lectura local). */
export const UPLOADABLE_TABLES = [
  'profiles',
  'lists',
  'items',
  'stores',
  'item_stores',
  'store_trips',
  'notification_prefs',
  'item_comments',
  'receipts',
  'receipt_lines',
  'restock_dismissals',
] as const;
export type UploadableTable = (typeof UPLOADABLE_TABLES)[number];

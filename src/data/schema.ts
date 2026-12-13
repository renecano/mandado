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

export const AppSchema = new Schema({ profiles, households, household_members, lists, items });

/** Tablas que el cliente puede escribir y subir (el resto es solo lectura local). */
export const UPLOADABLE_TABLES = ['profiles', 'lists', 'items'] as const;
export type UploadableTable = (typeof UPLOADABLE_TABLES)[number];

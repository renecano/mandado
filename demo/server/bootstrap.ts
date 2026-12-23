/**
 * Lo que Supabase ya trae y las migraciones dan por hecho: roles, `auth`, y las extensiones que no
 * existen en PGlite (pg_cron, pg_net, vault) como cascarones que no hacen nada. Con esto las
 * migraciones de `supabase/migrations` se aplican SIN cambios (salvo los `create extension` de las
 * dos extensiones que faltan, ver `withoutMissingExtensions`).
 */
export const BOOTSTRAP_SQL = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid;
$$;

create schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;
create extension pgcrypto with schema extensions;

create schema cron;
create function cron.schedule(text, text, text) returns bigint language sql as 'select 1::bigint';
create table cron.job (jobid bigint, jobname text);
create schema net;
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}',
  headers jsonb default '{}', timeout_milliseconds int default 5000)
  returns bigint language sql as 'select 1::bigint';
create schema vault;
create table vault.decrypted_secrets (name text, decrypted_secret text);
`;

export function withoutMissingExtensions(sql: string): string {
  return sql.replace(/^create extension if not exists (pg_net|pg_cron);$/gm, '');
}

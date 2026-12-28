/**
 * Lo que Supabase ya trae y las migraciones dan por hecho: roles, `auth`, y las extensiones que no
 * existen en PGlite ni hacen falta en Neon (pg_cron, pg_net, vault) como cascarones que no hacen
 * nada. Lo usan la demo (ADR 0012) y la app web (ADR 0013). Con esto las
 * migraciones de `supabase/migrations` se aplican SIN cambios (salvo los `create extension` de las
 * dos extensiones que faltan, ver `withoutMissingExtensions`).
 */
export const BOOTSTRAP_SQL = `
do $$
declare
  name text;
begin
  -- Los roles son de todo el servidor, no de una base: pueden existir ya.
  foreach name in array array['anon', 'authenticated', 'service_role'] loop
    if not exists (select 1 from pg_roles where rolname = name) then
      execute format('create role %I nologin', name);
    end if;
  end loop;
end;
$$;
-- En Neon el dueño no es superusuario: necesita permiso explícito para actuar como estos roles.
grant anon, authenticated to current_user with set true;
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

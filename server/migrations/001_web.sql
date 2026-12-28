-- App web sobre Neon (ADR 0013): lo que antes ponían Supabase Auth y el servicio de PowerSync.
-- Nada de este esquema es visible para los roles de la app: solo lo toca el servidor.

create schema mandado;

-- Llave con la que se firman las sesiones. Nace aquí para no tener que configurar un secreto.
create table mandado.config (
  only_row boolean primary key default true check (only_row),
  session_key text not null default encode(extensions.gen_random_bytes(32), 'hex')
);
insert into mandado.config default values;

alter table auth.users
  add column password_hash text,
  add column created_at timestamptz not null default now();

create table mandado.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Solo el hash: con una copia de la base no se puede entrar.
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  used_at timestamptz not null default now()
);
create index sessions_user_idx on mandado.sessions (user_id);

-- Intentos fallidos de entrar o de registrarse, para frenar a quien adivina.
create table mandado.failures (
  key text not null,
  at timestamptz not null default now()
);
create index failures_key_idx on mandado.failures (key, at);

-- ---------------------------------------------------------------- sincronización
-- `version` cambia con cada escritura; los teléfonos abiertos la vigilan.
create table mandado.state (
  only_row boolean primary key default true check (only_row),
  version bigint not null default 1
);
insert into mandado.state default values;

create table mandado.checkpoints (
  user_id uuid primary key references auth.users (id) on delete cascade,
  n bigint not null
);

create function mandado.bump_version() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update mandado.state set version = version + 1;
  return null;
end;
$$;

-- Diferidos: el candado sobre `state` se toma al confirmar, al final, y dos escrituras a la vez no
-- se traban entre sí.
do $$
declare
  name text;
begin
  foreach name in array array[
    'profiles', 'households', 'household_members', 'lists', 'items', 'stores', 'item_stores',
    'store_trips', 'notification_prefs', 'item_comments', 'activity_log', 'receipts',
    'receipt_lines', 'purchases', 'restock_dismissals'
  ] loop
    execute format(
      'create constraint trigger zz_bump_version after insert or update or delete on public.%I
       deferrable initially deferred for each row execute function mandado.bump_version()', name);
  end loop;
end;
$$;

-- La app web todavía no manda avisos push: sin quien vacíe la bandeja, solo crecería.
drop trigger items_enqueue_added on public.items;
drop trigger store_trips_enqueue on public.store_trips;
drop trigger item_comments_enqueue on public.item_comments;

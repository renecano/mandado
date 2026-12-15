-- Fase 2 · Tiendas, precio por tienda y "voy a [tienda]"
--
-- Modelo:
--   * stores: catálogo común (household_id null, solo lo escribe una migración) más tiendas
--     propias de cada hogar (household_id not null).
--   * item_stores: en qué tiendas se puede conseguir un artículo y su último precio (MXN, por la
--     unidad del artículo) con la fecha en que se vio. Una fila por (artículo, tienda).
--   * store_trips: "Ana va a Costco". Dispara el aviso a los demás (migración siguiente).
-- Todo se escribe directo con RLS (sirve sin conexión vía PowerSync); borrado lógico.

-- ---------------------------------------------------------------- stores
create table public.stores (
  id uuid primary key default gen_random_uuid(),
  household_id uuid references public.households (id) on delete cascade,
  slug text,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  kind text not null check (kind in ('supermercado', 'club', 'mercado', 'tienda', 'conveniencia')),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  -- Catálogo: sin hogar y con slug. Propia: con hogar y sin slug.
  constraint stores_catalog_shape check ((household_id is null) = (slug is not null))
);
create unique index stores_slug_idx on public.stores (slug) where slug is not null;
create unique index stores_household_name_idx
  on public.stores (household_id, lower(btrim(name)))
  where household_id is not null and deleted_at is null;
create index stores_household_idx on public.stores (household_id) where household_id is not null;

create trigger stores_set_updated_at
  before update on public.stores
  for each row execute function public.set_updated_at();

-- Catálogo común en México (consulta 2026-12-15: nombres de cadenas; sin datos de terceros).
insert into public.stores (slug, name, kind) values
  ('costco',          'Costco',          'club'),
  ('sams-club',       'Sam''s Club',     'club'),
  ('walmart',         'Walmart',         'supermercado'),
  ('bodega-aurrera',  'Bodega Aurrerá',  'supermercado'),
  ('soriana',         'Soriana',         'supermercado'),
  ('chedraui',        'Chedraui',        'supermercado'),
  ('la-comer',        'La Comer',        'supermercado'),
  ('garis',           'Garis',           'supermercado'),
  ('mercado',         'Mercado',         'mercado'),
  ('tiendita',        'Tiendita',        'tienda'),
  ('oxxo',            'Oxxo',            'conveniencia');

-- El nombre, el tipo y el hogar de una tienda propia no cambian de dueño; el catálogo es inmutable
-- para los clientes (no tienen permiso de escritura sobre filas sin hogar, ver RLS).
create function public.stores_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.household_id is distinct from old.household_id then
    raise exception 'household_id es inmutable' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger stores_guard
  before update on public.stores
  for each row execute function public.stores_guard();

alter table public.stores enable row level security;

create policy stores_select on public.stores
  for select to authenticated
  using (household_id is null or public.is_household_member(household_id));

create policy stores_insert_member on public.stores
  for insert to authenticated
  with check (
    household_id is not null
    and public.is_household_member(household_id)
    and created_by = (select auth.uid())
  );

create policy stores_update_member on public.stores
  for update to authenticated
  using (household_id is not null and public.is_household_member(household_id))
  with check (household_id is not null and public.is_household_member(household_id));

revoke all on public.stores from anon, authenticated;
grant select, insert on public.stores to authenticated;
grant update (name, kind, deleted_at) on public.stores to authenticated;

-- Una tienda solo se puede usar en un hogar si es del catálogo o de ese hogar.
create function public.store_usable_in(sid uuid, hid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.stores
    where id = sid and (household_id is null or household_id = hid)
  );
$$;
-- Los triggers corren con los permisos de quien escribe, así que debe poder ejecutarla.
revoke execute on function public.store_usable_in(uuid, uuid) from public, anon;
grant execute on function public.store_usable_in(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------- item_stores
create table public.item_stores (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items (id) on delete cascade,
  store_id uuid not null references public.stores (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  price numeric(10, 2) check (price is null or (price >= 0 and price < 1000000)),
  price_date date check (price_date is null or price_date >= date '2020-01-01'),
  price_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (item_id, store_id),
  constraint item_stores_price_pair check ((price is null) = (price_date is null))
);
create index item_stores_item_idx on public.item_stores (item_id);
create index item_stores_store_idx on public.item_stores (store_id) where deleted_at is null;
create index item_stores_household_idx on public.item_stores (household_id);

create trigger item_stores_set_updated_at
  before update on public.item_stores
  for each row execute function public.set_updated_at();

create function public.item_stores_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  item_household uuid;
begin
  select household_id into item_household from public.items where id = new.item_id;
  if item_household is null then
    raise exception 'el artículo no existe o no es visible' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.id is distinct from old.id
                           or new.item_id is distinct from old.item_id
                           or new.store_id is distinct from old.store_id) then
    raise exception 'id, item_id y store_id son inmutables' using errcode = 'P0001';
  end if;
  new.household_id := item_household;
  -- Sin esto se podría ligar la tienda propia de otro hogar (la FK no mira RLS).
  if tg_op = 'INSERT' and not public.store_usable_in(new.store_id, item_household) then
    raise exception 'la tienda no está disponible en este hogar' using errcode = '42501';
  end if;
  -- La fecha del precio la manda el teléfono (día local); se tolera un día de adelanto por zona horaria.
  if new.price_date is not null and new.price_date > current_date + 1 then
    raise exception 'la fecha del precio está en el futuro' using errcode = '22008';
  end if;
  -- Quién puso el último precio lo fija el servidor.
  if tg_op = 'INSERT' then
    new.price_by := case when new.price is null then null else (select auth.uid()) end;
  elsif new.price is distinct from old.price or new.price_date is distinct from old.price_date then
    new.price_by := case when new.price is null then null else (select auth.uid()) end;
  else
    new.price_by := old.price_by;
  end if;
  return new;
end;
$$;
create trigger item_stores_guard
  before insert or update on public.item_stores
  for each row execute function public.item_stores_guard();

alter table public.item_stores enable row level security;

create policy item_stores_select_member on public.item_stores
  for select to authenticated
  using (public.is_household_member(household_id));

create policy item_stores_insert_member on public.item_stores
  for insert to authenticated
  with check (public.is_household_member(household_id));

create policy item_stores_update_member on public.item_stores
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

revoke all on public.item_stores from anon, authenticated;
grant select, insert on public.item_stores to authenticated;
-- id, item_id, store_id y household_id aparecen en la lista porque la subida (PostgREST) usa
-- INSERT … ON CONFLICT (id) DO UPDATE con todas las columnas de la fila (dos teléfonos ligan el
-- mismo artículo y tienda con el mismo id). El trigger de arriba impide que cambien de verdad.
grant update (id, item_id, store_id, household_id, price, price_date, deleted_at)
  on public.item_stores to authenticated;

-- ---------------------------------------------------------------- store_trips
create table public.store_trips (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  store_id uuid not null references public.stores (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create index store_trips_household_idx on public.store_trips (household_id, created_at desc);

create function public.store_trips_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and not public.store_usable_in(new.store_id, new.household_id) then
    raise exception 'la tienda no está disponible en este hogar' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.household_id is distinct from old.household_id
                           or new.store_id is distinct from old.store_id
                           or new.user_id is distinct from old.user_id) then
    raise exception 'el viaje solo puede terminarse' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger store_trips_guard
  before insert or update on public.store_trips
  for each row execute function public.store_trips_guard();

alter table public.store_trips enable row level security;

create policy store_trips_select_member on public.store_trips
  for select to authenticated
  using (public.is_household_member(household_id));

-- Solo se puede avisar en nombre propio.
create policy store_trips_insert_member on public.store_trips
  for insert to authenticated
  with check (public.is_household_member(household_id) and user_id = (select auth.uid()));

create policy store_trips_update_own on public.store_trips
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.store_trips from anon, authenticated;
grant select, insert on public.store_trips to authenticated;
grant update (ended_at) on public.store_trips to authenticated;

-- ---------------------------------------------------------------- publicación para PowerSync
alter publication powersync add table public.stores, public.item_stores, public.store_trips;

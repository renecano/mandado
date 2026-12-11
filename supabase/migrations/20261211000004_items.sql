-- Fase 1 · Artículos de la lista
-- Las reglas de conflicto (primer palomeo gana, borrado terminal) se agregan en la
-- migración de conflictos (ADR 0003).

create table public.items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  quantity numeric(10, 3) not null default 1 check (quantity > 0),
  unit text not null default 'pieza'
    check (unit in ('pieza', 'kg', 'g', 'l', 'ml', 'paquete', 'caja')),
  category text not null default 'otros'
    check (category in (
      'frutas_verduras', 'carnes_pescados', 'lacteos_huevo', 'panaderia', 'despensa',
      'abarrotes_enlatados', 'bebidas', 'botanas_dulces', 'congelados', 'limpieza',
      'higiene_farmacia', 'bebes_mascotas', 'otros'
    )),
  note text check (note is null or char_length(note) <= 280),
  status text not null default 'pending' check (status in ('pending', 'bought')),
  added_by uuid not null default auth.uid() references public.profiles (id),
  bought_by uuid references public.profiles (id),
  bought_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint items_bought_consistent check (
    (status = 'bought' and bought_by is not null and bought_at is not null)
    or (status = 'pending' and bought_by is null and bought_at is null)
  )
);
create index items_list_idx on public.items (list_id) where deleted_at is null;
create index items_household_idx on public.items (household_id);

create trigger items_set_updated_at
  before update on public.items
  for each row execute function public.set_updated_at();

-- household_id siempre coincide con el de la lista y no cambia.
create function public.items_sync_household()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  list_household uuid;
begin
  select household_id into list_household from public.lists where id = new.list_id;
  if list_household is null then
    raise exception 'la lista no existe o no es visible' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.list_id is distinct from old.list_id then
    raise exception 'list_id es inmutable' using errcode = 'P0001';
  end if;
  new.household_id := list_household;
  return new;
end;
$$;

create trigger items_sync_household
  before insert or update on public.items
  for each row execute function public.items_sync_household();

alter table public.items enable row level security;

create policy items_select_member on public.items
  for select to authenticated
  using (public.is_household_member(household_id));

create policy items_insert_member on public.items
  for insert to authenticated
  with check (public.is_household_member(household_id) and added_by = (select auth.uid()));

create policy items_update_member on public.items
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

revoke all on public.items from anon, authenticated;
grant select, insert on public.items to authenticated;
grant update (name, quantity, unit, category, note, status, bought_by, bought_at, deleted_at)
  on public.items to authenticated;

-- ---------------------------------------------------------------- publicación para PowerSync
-- PowerSync replica estas tablas desde el WAL (publicación llamada "powersync").
create publication powersync for table
  public.profiles, public.households, public.household_members, public.lists, public.items;

-- Fase 1 · Hogares, miembros y listas
--
-- Modelo de escritura:
--   * Crear un hogar y aceptar invitaciones son RPC (SECURITY DEFINER) en línea:
--     el usuario aún no es miembro, así que RLS por sí sola no puede autorizarlo.
--   * Listas e ítems son escrituras directas con RLS (y funcionan offline vía PowerSync).

-- ---------------------------------------------------------------- tablas

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.household_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  unique (household_id, user_id)
);
create index household_members_user_idx on public.household_members (user_id);

create table public.lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index lists_household_idx on public.lists (household_id);

create trigger households_set_updated_at
  before update on public.households
  for each row execute function public.set_updated_at();
create trigger lists_set_updated_at
  before update on public.lists
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- helpers de pertenencia
-- SECURITY DEFINER para consultar household_members sin recursión de RLS.
-- Se usan igual en políticas y (por documentación) en Sync Streams.

create function public.is_household_member(hid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_members
    where household_id = hid and user_id = (select auth.uid())
  );
$$;

create function public.is_household_owner(hid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_members
    where household_id = hid and user_id = (select auth.uid()) and role = 'owner'
  );
$$;

create function public.shares_household_with(other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.household_members mine
    join public.household_members theirs on theirs.household_id = mine.household_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = other
  );
$$;

-- ---------------------------------------------------------------- integridad

-- Un hogar siempre conserva al menos un owner.
create function public.enforce_last_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.role = 'owner'
     and (tg_op = 'DELETE' or new.role <> 'owner')
     and not exists (
       select 1 from public.household_members
       where household_id = old.household_id and role = 'owner' and id <> old.id
     )
  then
    raise exception 'un hogar debe conservar al menos un owner'
      using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger household_members_last_owner
  before update or delete on public.household_members
  for each row execute function public.enforce_last_owner();

-- household_id de una lista no cambia.
create function public.lock_list_household()
returns trigger
language plpgsql
as $$
begin
  if new.household_id is distinct from old.household_id then
    raise exception 'household_id es inmutable' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger lists_lock_household
  before update on public.lists
  for each row execute function public.lock_list_household();

-- ---------------------------------------------------------------- RLS

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.lists enable row level security;

create policy households_select_member on public.households
  for select to authenticated
  using (public.is_household_member(id));

create policy households_update_owner on public.households
  for update to authenticated
  using (public.is_household_owner(id))
  with check (public.is_household_owner(id));

-- Ven la membresía completa de los hogares a los que pertenecen.
create policy members_select_member on public.household_members
  for select to authenticated
  using (public.is_household_member(household_id));

-- Solo el owner cambia roles y expulsa; cualquiera puede salirse (su propia fila).
create policy members_update_owner on public.household_members
  for update to authenticated
  using (public.is_household_owner(household_id))
  with check (public.is_household_owner(household_id));

create policy members_delete_owner_or_self on public.household_members
  for delete to authenticated
  using (public.is_household_owner(household_id) or user_id = (select auth.uid()));

create policy lists_select_member on public.lists
  for select to authenticated
  using (public.is_household_member(household_id));

create policy lists_insert_member on public.lists
  for insert to authenticated
  with check (public.is_household_member(household_id));

create policy lists_update_member on public.lists
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

-- Los miembros del mismo hogar se ven entre sí en profiles (nombre y avatar).
create policy profiles_select_housemate on public.profiles
  for select to authenticated
  using (public.shares_household_with(id));

-- ---------------------------------------------------------------- privilegios

revoke all on public.households, public.household_members, public.lists from anon, authenticated;
grant select on public.households to authenticated;
grant update (name) on public.households to authenticated;
grant select on public.household_members to authenticated;
grant update (role) on public.household_members to authenticated;
grant delete on public.household_members to authenticated;
grant select, insert, update (name, deleted_at) on public.lists to authenticated;

revoke execute on function
  public.is_household_member(uuid), public.is_household_owner(uuid), public.shares_household_with(uuid)
  from public, anon;
grant execute on function
  public.is_household_member(uuid), public.is_household_owner(uuid), public.shares_household_with(uuid)
  to authenticated;

-- ---------------------------------------------------------------- RPC: crear hogar

create function public.create_household(
  p_name text,
  p_list_name text default 'Casa',
  p_id uuid default gen_random_uuid()
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'se requiere sesión' using errcode = '42501';
  end if;
  insert into public.households (id, name, created_by) values (p_id, p_name, uid);
  insert into public.household_members (household_id, user_id, role) values (p_id, uid, 'owner');
  insert into public.lists (household_id, name) values (p_id, p_list_name);
  return p_id;
end;
$$;

revoke execute on function public.create_household(text, text, uuid) from public, anon;
grant execute on function public.create_household(text, text, uuid) to authenticated;

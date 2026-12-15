-- Fase 6 · Borrar la cuenta (requisito de las tiendas de apps)
--
-- Qué se borra y qué se conserva (decisión documentada en docs/PRIVACIDAD.md):
--   * Se BORRA lo personal: la cuenta, el perfil, la pertenencia a hogares, los tokens de aviso y
--     preferencias, sus avisos de "voy a", sus descartes de sugerencias.
--   * Los hogares en los que era la ÚNICA persona se borran completos (listas, artículos,
--     comentarios, tickets, compras, historial).
--   * Lo que agregó a un hogar con más personas SE QUEDA para ellas, sin su nombre (el autor pasa a
--     "nadie"): quitar de pronto la lista y los tickets de la familia les haría daño.
--   * Si era la única persona owner, la persona que lleva más tiempo en el hogar pasa a owner.

-- Las llaves a perfiles dejan de ser obligatorias donde el contenido se queda con la familia.
alter table public.households alter column created_by drop not null;
alter table public.households drop constraint households_created_by_fkey,
  add constraint households_created_by_fkey foreign key (created_by)
    references public.profiles (id) on delete set null;

alter table public.invitations alter column created_by drop not null;
alter table public.invitations drop constraint invitations_created_by_fkey,
  add constraint invitations_created_by_fkey foreign key (created_by)
    references public.profiles (id) on delete set null;

alter table public.items alter column added_by drop not null;
alter table public.items drop constraint items_added_by_fkey,
  add constraint items_added_by_fkey foreign key (added_by)
    references public.profiles (id) on delete set null;
alter table public.items drop constraint items_bought_by_fkey,
  add constraint items_bought_by_fkey foreign key (bought_by)
    references public.profiles (id) on delete set null;
-- Un artículo comprado por alguien que borró su cuenta sigue comprado, sin nombre.
alter table public.items drop constraint items_bought_consistent,
  add constraint items_bought_consistent check (
    (status = 'bought' and bought_at is not null)
    or (status = 'pending' and bought_by is null and bought_at is null)
  );

alter table public.item_comments alter column author_id drop not null;
alter table public.item_comments drop constraint item_comments_author_id_fkey,
  add constraint item_comments_author_id_fkey foreign key (author_id)
    references public.profiles (id) on delete set null;

alter table public.receipts alter column created_by drop not null;
alter table public.receipts drop constraint receipts_created_by_fkey,
  add constraint receipts_created_by_fkey foreign key (created_by)
    references public.profiles (id) on delete set null;

-- ---------------------------------------------------------------- bypass solo para el borrado
-- Las acciones de las llaves (SET NULL) disparan los triggers de guarda como cualquier UPDATE, y
-- esos triggers están para impedir que un cliente cambie el autor. Durante el borrado de cuenta
-- (y solo dentro de esa transacción) se dejan pasar. Ningún cliente puede fijar esta bandera:
-- solo se activa desde delete_my_account().
create function public.is_erasing()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('mandado.erasing', true), '') = 'on';
$$;
revoke execute on function public.is_erasing() from public, anon;
grant execute on function public.is_erasing() to authenticated;

create or replace function public.items_conflict_policy()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
begin
  -- 1) Borrado.
  if old.deleted_at is null then
    new.deleted_by := case when new.deleted_at is null then null else actor end;
  elsif new.deleted_at is null
    and coalesce(current_setting('mandado.restoring', true), '') = 'on' then
    new.deleted_by := null; -- restore_item
  else
    new.deleted_at := old.deleted_at;
    if new.deleted_by is not null then
      new.deleted_by := old.deleted_by;
    end if;
  end if;

  -- 2) Dos personas palomean el mismo artículo: gana la primera en llegar.
  --    (Al borrar una cuenta, bought_by pasa a nulo y eso no es una segunda persona palomeando.)
  if old.status = 'bought' and new.status = 'bought' and not public.is_erasing() then
    new.bought_by := old.bought_by;
    new.bought_at := old.bought_at;
  end if;

  -- 3) Quien palomea es quien hace la petición y la hora no puede estar en el futuro.
  if old.status = 'pending' and new.status = 'bought' then
    if actor is not null then
      new.bought_by := actor;
    end if;
    new.bought_at := least(new.bought_at, now());
  end if;

  return new;
end;
$$;

create or replace function public.item_stores_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  item_household uuid;
begin
  if public.is_erasing() then
    return new;
  end if;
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
  if tg_op = 'INSERT' and not public.store_usable_in(new.store_id, item_household) then
    raise exception 'la tienda no está disponible en este hogar' using errcode = '42501';
  end if;
  if new.price_date is not null and new.price_date > current_date + 1 then
    raise exception 'la fecha del precio está en el futuro' using errcode = '22008';
  end if;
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

create or replace function public.item_comments_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  item_household uuid;
begin
  if public.is_erasing() then
    return new;
  end if;
  select household_id into item_household from public.items where id = new.item_id;
  if item_household is null then
    raise exception 'el artículo no existe o no es visible' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.id is distinct from old.id
                           or new.item_id is distinct from old.item_id
                           or new.author_id is distinct from old.author_id
                           or new.body is distinct from old.body) then
    raise exception 'un comentario solo puede borrarse, no editarse' using errcode = 'P0001';
  end if;
  new.household_id := item_household;
  if tg_op = 'UPDATE' and old.deleted_at is not null then
    new.deleted_at := old.deleted_at;
  end if;
  return new;
end;
$$;

create or replace function public.receipts_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_erasing() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.store_id is not null and not public.store_usable_in(new.store_id, new.household_id) then
      raise exception 'tienda no disponible para este hogar' using errcode = '42501';
    end if;
    if new.purchased_on > current_date + 1 then
      raise exception 'la fecha del ticket está en el futuro' using errcode = '22008';
    end if;
  else
    if new.id is distinct from old.id or new.household_id is distinct from old.household_id
       or new.store_id is distinct from old.store_id or new.purchased_on is distinct from old.purchased_on
       or new.total is distinct from old.total or new.created_by is distinct from old.created_by then
      raise exception 'un ticket solo puede borrarse, no editarse' using errcode = 'P0001';
    end if;
    if old.deleted_at is not null then
      new.deleted_at := old.deleted_at;
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- RPC
create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  h record;
  successor uuid;
begin
  if uid is null then
    raise exception 'se requiere sesión' using errcode = '42501';
  end if;
  perform set_config('mandado.erasing', 'on', true);

  for h in select household_id, role from public.household_members where user_id = uid loop
    if not exists (
      select 1 from public.household_members
      where household_id = h.household_id and user_id <> uid
    ) then
      -- Era la única persona: el hogar completo se va con ella.
      delete from public.households where id = h.household_id;
    elsif h.role = 'owner' and not exists (
      select 1 from public.household_members
      where household_id = h.household_id and role = 'owner' and user_id <> uid
    ) then
      select user_id into successor from public.household_members
      where household_id = h.household_id and user_id <> uid
      order by joined_at, id limit 1;
      update public.household_members set role = 'owner'
      where household_id = h.household_id and user_id = successor;
    end if;
  end loop;

  -- Cascada: perfil, membresías, tokens, preferencias, "voy a", descartes, usos de invitación.
  -- SET NULL: autoría de lo que se queda en hogares compartidos.
  delete from auth.users where id = uid;

  -- La bandera dura solo lo que dura el borrado, aunque la transacción siga con otras cosas.
  perform set_config('mandado.erasing', 'off', true);
end;
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

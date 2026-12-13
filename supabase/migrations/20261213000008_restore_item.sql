-- Fase 1 · Deshacer borrado (ADR 0003, caso 2)
--
-- El borrado sigue ganando en visibilidad: ningún cambio posterior resucita un artículo.
-- Pero los cambios de otras personas ya no se tiran: se guardan en la fila oculta, y si
-- quien borró deshace, el artículo vuelve con ellos. La única forma de deshacer es la RPC
-- restore_item.

-- Quién borró; lo fija el servidor (el cliente no tiene permiso de escribir la columna).
alter table public.items
  add column deleted_by uuid references public.profiles (id) on delete set null;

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
    -- Se conserva quién borró primero (null solo llega al eliminarse esa cuenta).
    if new.deleted_by is not null then
      new.deleted_by := old.deleted_by;
    end if;
  end if;

  -- 2) Dos personas palomean el mismo artículo: gana la primera en llegar.
  if old.status = 'bought' and new.status = 'bought' then
    new.bought_by := old.bought_by;
    new.bought_at := old.bought_at;
  end if;

  -- 3) Quien palomea es quien hace la petición (no se puede atribuir la compra a otra
  --    persona) y la hora no puede estar en el futuro.
  if old.status = 'pending' and new.status = 'bought' then
    if actor is not null then
      new.bought_by := actor;
    end if;
    new.bought_at := least(new.bought_at, now());
  end if;

  -- 4) Cualquier otro campo lo decide el último en llegar (por columna).
  return new;
end;
$$;

-- true: el artículo quedó visible. false: lo borró otra persona y sigue borrado.
create function public.restore_item(p_item_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  hid uuid;
  was_deleted_at timestamptz;
  was_deleted_by uuid;
begin
  select household_id, deleted_at, deleted_by into hid, was_deleted_at, was_deleted_by
  from public.items where id = p_item_id
  for update;

  if uid is null or hid is null or not public.is_household_member(hid) then
    raise exception 'sin acceso al artículo' using errcode = '42501';
  end if;
  if was_deleted_at is null then
    return true;
  end if;
  if was_deleted_by is not null and was_deleted_by <> uid then
    return false;
  end if;

  perform set_config('mandado.restoring', 'on', true);
  update public.items set deleted_at = null where id = p_item_id;
  perform set_config('mandado.restoring', 'off', true);
  return true;
end;
$$;

revoke execute on function public.restore_item(uuid) from public, anon;
grant execute on function public.restore_item(uuid) to authenticated;

-- Fase 1 · Política de conflictos (ADR 0003)
--
-- Se aplica en Postgres para que valga igual para cualquier cliente. Los triggers se
-- llaman "*_z_*" para ejecutarse DESPUÉS de set_updated_at y de la sincronización de
-- household_id (los BEFORE ROW disparan en orden alfabético): lo que devuelven es la fila final.

create function public.items_conflict_policy()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
begin
  -- 1) Borrado terminal: nada cambia en una fila ya borrada (ni siquiera updated_at).
  --    Cubre "uno edita mientras otro borra" y evita resucitar artículos con un cambio viejo.
  if old.deleted_at is not null then
    return old;
  end if;

  -- 2) Dos personas palomean el mismo artículo: gana la primera en llegar.
  if old.status = 'bought' and new.status = 'bought' then
    new.bought_by := old.bought_by;
    new.bought_at := old.bought_at;
  end if;

  -- 3) Quien palomea es quien hace la petición (no se puede atribuir la compra a otra
  --    persona) y la hora no puede estar en el futuro. La hora del cliente se respeta
  --    porque con conexión intermitente es la hora real de la compra.
  if old.status = 'pending' and new.status = 'bought' then
    if actor is not null then
      new.bought_by := actor;
    end if;
    new.bought_at := least(new.bought_at, now());
  end if;

  -- 4) La cantidad (y cualquier otro campo) la decide el último en llegar: el UPDATE ya
  --    trae solo las columnas que cambió cada cliente, así que no se pisan campos distintos.
  return new;
end;
$$;

create trigger items_z_conflict_policy
  before update on public.items
  for each row execute function public.items_conflict_policy();

-- Las listas siguen la misma regla de borrado terminal.
create function public.lists_conflict_policy()
returns trigger
language plpgsql
as $$
begin
  if old.deleted_at is not null then
    return old;
  end if;
  return new;
end;
$$;

create trigger lists_z_conflict_policy
  before update on public.lists
  for each row execute function public.lists_conflict_policy();

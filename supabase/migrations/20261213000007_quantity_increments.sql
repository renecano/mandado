-- Fase 1 · Sumas concurrentes sin pérdida (ADR 0003, caso 3)
--
-- "Sumar cantidad" sube un delta, no el valor absoluto: el servidor hace
-- quantity = quantity + delta bajo el bloqueo de la fila, así que dos personas que suman
-- sin conexión conservan ambas sumas. Editar la cantidad a mano sigue siendo un UPDATE
-- absoluto (último en llegar gana).

-- Registro de sumas aplicadas. Sirve para que reintentar la subida (respuesta perdida por
-- un corte de red) no sume dos veces. El cliente no lee ni escribe esta tabla.
create table public.quantity_increments (
  op_id uuid primary key,
  item_id uuid not null references public.items (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  delta numeric(10, 3) not null check (delta > 0),
  applied_at timestamptz not null default now()
);
create index quantity_increments_item_idx on public.quantity_increments (item_id);
create index quantity_increments_user_idx on public.quantity_increments (user_id);

alter table public.quantity_increments enable row level security;
revoke all on public.quantity_increments from anon, authenticated;

-- SECURITY DEFINER para poder escribir el registro; el permiso sobre el artículo se
-- comprueba explícitamente con la misma regla que las políticas RLS de items.
-- Devuelve la cantidad resultante.
create function public.increment_item_quantity(
  p_item_id uuid,
  p_delta numeric,
  p_op_id uuid default gen_random_uuid()
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  hid uuid;
  result numeric;
begin
  select household_id into hid from public.items where id = p_item_id;
  -- Mismo error si el artículo no existe o no es del hogar: no revela su existencia.
  if uid is null or hid is null or not public.is_household_member(hid) then
    raise exception 'sin acceso al artículo' using errcode = '42501';
  end if;
  if p_delta is null or p_delta <= 0 then
    raise exception 'la suma debe ser positiva' using errcode = '22023';
  end if;

  insert into public.quantity_increments (op_id, item_id, user_id, delta)
  values (p_op_id, p_item_id, uid, p_delta)
  on conflict (op_id) do nothing;
  if found then
    update public.items set quantity = quantity + p_delta where id = p_item_id;
  end if;

  select quantity into result from public.items where id = p_item_id;
  return result;
end;
$$;

revoke execute on function public.increment_item_quantity(uuid, numeric, uuid) from public, anon;
grant execute on function public.increment_item_quantity(uuid, numeric, uuid) to authenticated;

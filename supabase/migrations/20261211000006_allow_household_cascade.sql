-- Corrección: enforce_last_owner bloqueaba el borrado en cascada de un hogar completo
-- (al borrar households se borran sus miembros, incluido el último owner).
-- Si el hogar ya no existe, borrar sus miembros es legítimo.

create or replace function public.enforce_last_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.role = 'owner'
     and (tg_op = 'DELETE' or new.role <> 'owner')
     and exists (select 1 from public.households where id = old.household_id)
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

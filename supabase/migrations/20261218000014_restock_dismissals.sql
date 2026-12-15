-- Fase 5 · Sugerencias de recompra: descartes
--
-- La predicción se calcula en el teléfono a partir de `purchases` (ya sincronizada, funciona sin
-- conexión). Lo único que necesita guardarse es qué sugerencias se descartaron, para que no
-- vuelvan a salir enseguida (y para que los demás miembros del hogar tampoco las vean).
create table public.restock_dismissals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  item_key text not null default '',
  item_name text not null check (char_length(btrim(item_name)) between 1 and 120),
  dismissed_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  dismissed_on date not null default (now() at time zone 'America/Mexico_City')::date,
  created_at timestamptz not null default now()
);
create index restock_dismissals_household_idx on public.restock_dismissals (household_id, item_key);

-- La clave y el día los fija el servidor: el cliente no decide a qué producto se refiere ni cuándo.
create function public.restock_dismissals_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.item_key := public.item_key(new.item_name);
  if new.item_key = '' then
    raise exception 'nombre de producto inválido' using errcode = '23514';
  end if;
  new.dismissed_on := (now() at time zone 'America/Mexico_City')::date;
  return new;
end;
$$;
create trigger restock_dismissals_guard
  before insert on public.restock_dismissals
  for each row execute function public.restock_dismissals_guard();

alter table public.restock_dismissals enable row level security;
create policy restock_dismissals_select_member on public.restock_dismissals
  for select to authenticated using (public.is_household_member(household_id));
create policy restock_dismissals_insert_member on public.restock_dismissals
  for insert to authenticated
  with check (public.is_household_member(household_id) and dismissed_by = (select auth.uid()));
-- Solo inserción: un descarte no se edita ni se borra desde la app.
revoke all on public.restock_dismissals from anon, authenticated;
grant select, insert on public.restock_dismissals to authenticated;

-- Se conservan 120 días: la predicción solo mira los últimos 60.
create function public.purge_restock_dismissals()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.restock_dismissals where created_at < now() - interval '120 days';
$$;
revoke execute on function public.purge_restock_dismissals() from public, anon, authenticated;
grant execute on function public.purge_restock_dismissals() to service_role;
select cron.schedule('mandado-purge-dismissals', '41 3 * * *', 'select public.purge_restock_dismissals()');

alter publication powersync add table public.restock_dismissals;

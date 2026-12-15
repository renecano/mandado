-- Fase 4 · Tickets de compra e historial de compras
--
--   * receipts / receipt_lines: lo que el usuario confirmó tras leer un ticket (la foto NO se
--     guarda aquí: se lee en el teléfono y se descarta). Se escriben directo con RLS (offline).
--   * purchases: historial de compras por producto, alimentado SOLO por triggers del servidor
--     (al palomear un artículo y al guardar un ticket). Es la base de las predicciones (Fase 5).

-- Misma normalización que `normalizeName` en src/features/receipts/text.ts (hay una prueba que
-- compara ambas con los mismos casos): sin acentos, minúsculas, solo [a-z0-9] separados por 1 espacio.
create function public.item_key(p text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select btrim(regexp_replace(
    lower(translate(p, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')),
    '[^a-z0-9]+', ' ', 'g'));
$$;
grant execute on function public.item_key(text) to authenticated;

-- ---------------------------------------------------------------- receipts
create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  store_id uuid references public.stores (id) on delete set null,
  -- Nombre leído del ticket cuando no corresponde a ninguna tienda conocida.
  store_text text check (store_text is null or char_length(store_text) <= 80),
  purchased_on date not null,
  total numeric(12, 2) check (total is null or total >= 0),
  source text not null default 'scan' check (source in ('scan', 'manual')),
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index receipts_household_idx on public.receipts (household_id, purchased_on desc);

create trigger receipts_set_updated_at
  before update on public.receipts
  for each row execute function public.set_updated_at();

create function public.receipts_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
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
create trigger receipts_guard
  before insert or update on public.receipts
  for each row execute function public.receipts_guard();

alter table public.receipts enable row level security;
create policy receipts_select_member on public.receipts
  for select to authenticated using (public.is_household_member(household_id));
create policy receipts_insert_member on public.receipts
  for insert to authenticated
  with check (public.is_household_member(household_id) and created_by = (select auth.uid()));
create policy receipts_update_member on public.receipts
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
revoke all on public.receipts from anon, authenticated;
grant select, insert on public.receipts to authenticated;
grant update (deleted_at) on public.receipts to authenticated;

-- ---------------------------------------------------------------- receipt_lines
create table public.receipt_lines (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.receipts (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  position int not null default 0,
  -- Texto tal como lo leyó el OCR (para auditar y para mejorar el lector) y el nombre ya corregido.
  raw_text text check (raw_text is null or char_length(raw_text) <= 300),
  description text not null check (char_length(btrim(description)) between 1 and 120),
  quantity numeric(10, 3) not null default 1 check (quantity > 0),
  unit_price numeric(10, 2) check (unit_price is null or unit_price >= 0),
  line_total numeric(10, 2) not null check (line_total >= 0),
  matched_item_id uuid references public.items (id) on delete set null,
  created_at timestamptz not null default now()
);
create index receipt_lines_receipt_idx on public.receipt_lines (receipt_id, position);
create index receipt_lines_household_idx on public.receipt_lines (household_id);

create function public.receipt_lines_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r_household uuid;
  i_household uuid;
begin
  select household_id into r_household from public.receipts where id = new.receipt_id;
  if r_household is null then
    raise exception 'el ticket no existe o no es visible' using errcode = '42501';
  end if;
  new.household_id := r_household;
  if new.matched_item_id is not null then
    select household_id into i_household from public.items where id = new.matched_item_id;
    if i_household is distinct from r_household then
      raise exception 'el artículo no es de este hogar' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
create trigger receipt_lines_guard
  before insert on public.receipt_lines
  for each row execute function public.receipt_lines_guard();

alter table public.receipt_lines enable row level security;
create policy receipt_lines_select_member on public.receipt_lines
  for select to authenticated using (public.is_household_member(household_id));
create policy receipt_lines_insert_member on public.receipt_lines
  for insert to authenticated with check (public.is_household_member(household_id));
revoke all on public.receipt_lines from anon, authenticated;
grant select, insert on public.receipt_lines to authenticated;

-- ---------------------------------------------------------------- purchases
create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  item_key text not null check (item_key <> ''),
  item_name text not null,
  store_id uuid references public.stores (id) on delete set null,
  quantity numeric(10, 3) not null default 1,
  unit_price numeric(10, 2),
  purchased_on date not null,
  source text not null check (source in ('manual', 'receipt')),
  receipt_id uuid references public.receipts (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  -- Una compra por producto y día: palomear a mano y subir el ticket el mismo día no la duplica.
  unique (household_id, item_key, purchased_on)
);
create index purchases_household_idx on public.purchases (household_id, item_key, purchased_on);

alter table public.purchases enable row level security;
create policy purchases_select_member on public.purchases
  for select to authenticated using (public.is_household_member(household_id));
-- Sin permisos de escritura para el cliente: solo los triggers de abajo escriben.
revoke all on public.purchases from anon, authenticated;
grant select on public.purchases to authenticated;

-- Palomear a mano deja una compra; despalomear el mismo día la retira.
create function public.purchases_from_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  key text := public.item_key(new.name);
  day date := (coalesce(new.bought_at, now()) at time zone 'America/Mexico_City')::date;
begin
  if key = '' then
    return null;
  end if;
  if old.status = 'pending' and new.status = 'bought' then
    insert into public.purchases
      (household_id, item_key, item_name, quantity, purchased_on, source, created_by)
    values (new.household_id, key, new.name, new.quantity, day, 'manual', new.bought_by)
    on conflict (household_id, item_key, purchased_on) do update
      set deleted_at = null
      where public.purchases.deleted_at is not null;
  elsif old.status = 'bought' and new.status = 'pending' then
    update public.purchases set deleted_at = now()
    where household_id = new.household_id and item_key = key
      and purchased_on = (coalesce(old.bought_at, now()) at time zone 'America/Mexico_City')::date
      and source = 'manual' and deleted_at is null;
  end if;
  return null;
end;
$$;
create trigger items_purchases
  after update on public.items
  for each row execute function public.purchases_from_item();

-- Un renglón de ticket es la compra más completa (tienda y precio): reemplaza a la manual del día.
create function public.purchases_from_receipt_line()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rec public.receipts%rowtype;
  name text;
  key text;
begin
  select * into rec from public.receipts where id = new.receipt_id;
  if rec.id is null or rec.deleted_at is not null then
    return null;
  end if;
  name := coalesce((select i.name from public.items i where i.id = new.matched_item_id), new.description);
  key := public.item_key(name);
  if key = '' then
    return null;
  end if;
  insert into public.purchases
    (household_id, item_key, item_name, store_id, quantity, unit_price, purchased_on, source, receipt_id, created_by)
  values (rec.household_id, key, name, rec.store_id, new.quantity,
          coalesce(new.unit_price, round(new.line_total / new.quantity, 2)),
          rec.purchased_on, 'receipt', rec.id, rec.created_by)
  on conflict (household_id, item_key, purchased_on) do update
    set source = 'receipt',
        store_id = excluded.store_id,
        unit_price = excluded.unit_price,
        receipt_id = excluded.receipt_id,
        created_by = excluded.created_by,
        deleted_at = null,
        -- Dos renglones del mismo ticket con el mismo producto suman; si había otra compra, se reemplaza.
        quantity = case when public.purchases.receipt_id = excluded.receipt_id
                        then public.purchases.quantity + excluded.quantity
                        else excluded.quantity end;
  return null;
end;
$$;
create trigger receipt_lines_purchases
  after insert on public.receipt_lines
  for each row execute function public.purchases_from_receipt_line();

-- Borrar un ticket retira las compras que generó.
create function public.purchases_from_receipt_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.deleted_at is null and new.deleted_at is not null then
    update public.purchases set deleted_at = now() where receipt_id = new.id and deleted_at is null;
  end if;
  return null;
end;
$$;
create trigger receipts_purchases_delete
  after update on public.receipts
  for each row execute function public.purchases_from_receipt_delete();

revoke execute on function public.purchases_from_item(), public.purchases_from_receipt_line(),
  public.purchases_from_receipt_delete() from public, anon, authenticated;

-- ---------------------------------------------------------------- historial de actividad
alter table public.activity_log drop constraint activity_log_kind_check;
alter table public.activity_log add constraint activity_log_kind_check check (kind in (
  'item_added', 'item_bought', 'item_deleted', 'item_restored', 'comment_added', 'store_trip',
  'receipt_added'
));

create function public.log_receipt_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.log_activity(
    new.household_id, new.created_by, 'receipt_added', null, null, new.store_id,
    coalesce((select name from public.stores where id = new.store_id), new.store_text));
  return null;
end;
$$;
create trigger receipts_log_added
  after insert on public.receipts
  for each row execute function public.log_receipt_added();

alter publication powersync add table public.receipts, public.receipt_lines, public.purchases;

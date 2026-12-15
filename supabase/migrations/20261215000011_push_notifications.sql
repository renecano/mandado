-- Fase 2 · Avisos push
--
-- Flujo (docs/adr/0005-avisos-push.md):
--   1. Triggers de items y store_trips escriben eventos en notification_outbox (nadie más puede).
--   2. pg_cron llama cada 30 s a dispatch_notifications(), que despierta la Edge Function
--      send-notifications solo si hay algo vencido.
--   3. La función llama a claim_notifications(): agrupa los eventos, decide quién recibe qué
--      (nunca el autor, respetando preferencias) y devuelve un renglón por token.
--   4. La función los manda por el Expo Push Service y revisa los recibos 15 min después.
-- Todo el reparto vive en SQL para poder probarlo con pgTAP sobre las mismas tablas y RLS.

create extension if not exists pg_net;
create extension if not exists pg_cron;

-- ---------------------------------------------------------------- tokens
-- Un token de Expo por instalación. No se sincroniza ni se lee desde el cliente: solo las RPC.
create table public.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[^\]]{1,200}\]$'),
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text not null default 'android' check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;

-- Si en el mismo teléfono entra otra cuenta, el token pasa a ser de esa cuenta: así la anterior
-- deja de recibir avisos en un teléfono que ya no usa.
create function public.register_push_token(p_token text, p_platform text default 'android')
returns void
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
  insert into public.push_tokens (token, user_id, platform)
  values (p_token, uid, p_platform)
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;

create function public.unregister_push_token(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_tokens where token = p_token and user_id = (select auth.uid());
$$;

revoke execute on function public.register_push_token(text, text) from public, anon;
revoke execute on function public.unregister_push_token(text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;

-- ---------------------------------------------------------------- preferencias
-- id = id del usuario (PowerSync exige una columna id). Sin fila, todo está activado.
create table public.notification_prefs (
  id uuid primary key references public.profiles (id) on delete cascade,
  items_added boolean not null default true,
  store_trips boolean not null default true,
  comments boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger notification_prefs_set_updated_at
  before update on public.notification_prefs
  for each row execute function public.set_updated_at();

alter table public.notification_prefs enable row level security;
create policy notification_prefs_select_own on public.notification_prefs
  for select to authenticated using (id = (select auth.uid()));
create policy notification_prefs_insert_own on public.notification_prefs
  for insert to authenticated with check (id = (select auth.uid()));
create policy notification_prefs_update_own on public.notification_prefs
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke all on public.notification_prefs from anon, authenticated;
grant select, insert on public.notification_prefs to authenticated;
grant update (items_added, store_trips, comments) on public.notification_prefs to authenticated;

-- ---------------------------------------------------------------- bandeja de salida
create table public.notification_outbox (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('items_added', 'store_trip', 'comment')),
  -- Eventos con la misma clave se mandan en un solo aviso.
  group_key text not null,
  household_id uuid not null references public.households (id) on delete cascade,
  actor_id uuid not null references public.profiles (id) on delete cascade,
  item_id uuid references public.items (id) on delete cascade,
  store_id uuid references public.stores (id) on delete cascade,
  -- Segundos sin eventos nuevos del grupo antes de mandarlo (0 = de inmediato).
  quiet_seconds int not null default 0 check (quiet_seconds >= 0),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  attempts int not null default 0
);
create index notification_outbox_pending_idx on public.notification_outbox (group_key)
  where claimed_at is null;
alter table public.notification_outbox enable row level security;
revoke all on public.notification_outbox from anon, authenticated;

create table public.push_receipts (
  ticket_id text primary key,
  token text not null,
  created_at timestamptz not null default now()
);
alter table public.push_receipts enable row level security;
revoke all on public.push_receipts from anon, authenticated;

-- ---------------------------------------------------------------- triggers que generan eventos
-- Artículo nuevo: se agrupa por hogar y autor, y espera 60 s sin más altas para mandarse.
create function public.enqueue_item_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.deleted_at is null and exists (
    select 1 from public.household_members
    where household_id = new.household_id and user_id <> new.added_by
  ) then
    insert into public.notification_outbox
      (kind, group_key, household_id, actor_id, item_id, quiet_seconds)
    values ('items_added', 'items:' || new.household_id || ':' || new.added_by,
            new.household_id, new.added_by, new.id, 60);
  end if;
  return null;
end;
$$;
create trigger items_enqueue_added
  after insert on public.items
  for each row execute function public.enqueue_item_added();

-- "X va a [tienda]": inmediato. Si la misma persona avisa de la misma tienda otra vez en menos de
-- 10 minutos no se vuelve a notificar (evita avisos repetidos por toques de más).
create function public.enqueue_store_trip()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.store_trips t
    where t.household_id = new.household_id and t.user_id = new.user_id
      and t.store_id = new.store_id and t.id <> new.id
      and t.created_at > now() - interval '10 minutes'
  ) then
    insert into public.notification_outbox
      (kind, group_key, household_id, actor_id, store_id, quiet_seconds)
    values ('store_trip', 'trip:' || new.id, new.household_id, new.user_id, new.store_id, 0);
  end if;
  return null;
end;
$$;
create trigger store_trips_enqueue
  after insert on public.store_trips
  for each row execute function public.enqueue_store_trip();

-- ---------------------------------------------------------------- reparto
-- Grupos vencidos: sin eventos nuevos durante su `quiet_seconds`, o esperando más de p_max_wait.
create function public.due_notification_groups(p_max_wait interval default interval '5 minutes')
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select group_key
  from public.notification_outbox
  where claimed_at is null and attempts < 5
  group by group_key
  having max(created_at) + max(quiet_seconds) * interval '1 second' <= now()
      or min(created_at) + p_max_wait <= now();
$$;

-- Toma los grupos vencidos y devuelve un renglón por (aviso, token de un destinatario).
-- Reglas: nunca se avisa al autor; solo a miembros actuales del hogar; solo si su preferencia
-- lo permite (sin fila = sí); los artículos borrados antes de mandarse no cuentan.
create function public.claim_notifications(p_max_wait interval default interval '5 minutes')
returns table (
  kind text,
  household_id uuid,
  household_name text,
  actor_id uuid,
  actor_name text,
  store_id uuid,
  store_name text,
  store_pending int,
  item_names text[],
  item_count int,
  recipient_id uuid,
  token text,
  event_ids bigint[]
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  return query
  with locked as (
    select o.id from public.notification_outbox o
    where o.claimed_at is null and o.attempts < 5
    order by o.id
    for update skip locked
  ),
  claimed as (
    update public.notification_outbox o
    set claimed_at = now(), attempts = o.attempts + 1
    from locked l
    where o.id = l.id and o.group_key in (select public.due_notification_groups(p_max_wait))
    returning o.*
  ),
  g as (
    select c.group_key,
           (array_agg(c.kind))[1] as kind,
           (array_agg(c.household_id))[1] as household_id,
           (array_agg(c.actor_id))[1] as actor_id,
           (array_agg(c.store_id))[1] as store_id,
           array_agg(c.id order by c.id) as event_ids,
           array_agg(c.item_id order by c.id) filter (where c.item_id is not null) as item_ids
    from claimed c
    group by c.group_key
  )
  select g.kind, g.household_id, h.name, g.actor_id, p.display_name,
         g.store_id, s.name,
         coalesce(pend.n, 0),
         coalesce(n.names[1:5], '{}'::text[]),
         coalesce(n.cnt, 0),
         m.user_id, t.token, g.event_ids
  from g
  join public.households h on h.id = g.household_id
  join public.profiles p on p.id = g.actor_id
  left join public.stores s on s.id = g.store_id
  left join lateral (
    select array_agg(i.name order by u.ord) as names, count(*)::int as cnt
    from unnest(g.item_ids) with ordinality as u(id, ord)
    join public.items i on i.id = u.id and i.deleted_at is null
  ) n on true
  left join lateral (
    select count(*)::int as n
    from public.item_stores x
    join public.items i on i.id = x.item_id
    where x.store_id = g.store_id and x.household_id = g.household_id and x.deleted_at is null
      and i.deleted_at is null and i.status = 'pending'
  ) pend on g.kind = 'store_trip'
  join public.household_members m on m.household_id = g.household_id and m.user_id <> g.actor_id
  left join public.notification_prefs np on np.id = m.user_id
  join public.push_tokens t on t.user_id = m.user_id
  where (g.kind <> 'items_added' or coalesce(n.cnt, 0) > 0)
    and case g.kind
          when 'items_added' then coalesce(np.items_added, true)
          when 'store_trip' then coalesce(np.store_trips, true)
          else coalesce(np.comments, true)
        end;
end;
$$;

-- Si el envío falla, los eventos vuelven a la cola (hasta 5 intentos en total).
create function public.release_notifications(p_event_ids bigint[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notification_outbox set claimed_at = null where id = any (p_event_ids);
$$;

-- Expo avisa (ticket de error o recibo) que el token ya no existe: se deja de intentar.
create function public.remove_push_tokens(p_tokens text[])
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_tokens where token = any (p_tokens);
$$;

-- Limpieza: eventos entregados con más de 7 días.
create function public.purge_notifications()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.notification_outbox where claimed_at < now() - interval '7 days';
  delete from public.push_receipts where created_at < now() - interval '2 days';
$$;

revoke execute on function
  public.due_notification_groups(interval), public.claim_notifications(interval),
  public.release_notifications(bigint[]), public.remove_push_tokens(text[]),
  public.purge_notifications()
from public, anon, authenticated;
grant execute on function
  public.due_notification_groups(interval), public.claim_notifications(interval),
  public.release_notifications(bigint[]), public.remove_push_tokens(text[]),
  public.purge_notifications()
to service_role;

-- ---------------------------------------------------------------- despertar la Edge Function
-- La URL y la llave de la función viven en Vault (se cargan una vez, ver docs/SETUP.md): no
-- están en el repo y cada entorno (local, CI, remoto) usa las suyas. Sin ellas no hace nada.
create function public.dispatch_notifications()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  fn_url text;
  fn_key text;
begin
  if not exists (select 1 from public.due_notification_groups())
     and not exists (
       select 1 from public.push_receipts where created_at < now() - interval '15 minutes'
     ) then
    return;
  end if;
  select decrypted_secret into fn_url from vault.decrypted_secrets where name = 'push_function_url';
  select decrypted_secret into fn_key from vault.decrypted_secrets where name = 'push_function_key';
  if fn_url is null or fn_key is null then
    return;
  end if;
  perform net.http_post(
    url := fn_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || fn_key
    ),
    timeout_milliseconds := 20000
  );
end;
$$;
revoke execute on function public.dispatch_notifications() from public, anon, authenticated;

select cron.schedule('mandado-dispatch-notifications', '30 seconds',
                     'select public.dispatch_notifications()');
select cron.schedule('mandado-purge-notifications', '17 3 * * *',
                     'select public.purge_notifications()');

alter publication powersync add table public.notification_prefs;

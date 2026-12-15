-- Fase 3 · Comentarios por artículo e historial de actividad del hogar
--
--   * item_comments: hilo pegado a cada artículo; se escribe directo con RLS (sirve sin conexión).
--     Solo se puede agregar y borrar (borrado lógico, solo quien lo escribió); no se edita.
--   * activity_log: historial del hogar. Lo escriben ÚNICAMENTE triggers del servidor, con la
--     identidad de quien hace la petición (auth.uid()). El cliente solo lo lee: no se puede
--     falsificar ni borrar desde la app.
--   * Los avisos de comentarios llegan a quien participa en el hilo (ver claim_notifications).

-- ---------------------------------------------------------------- comentarios
create table public.item_comments (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index item_comments_item_idx on public.item_comments (item_id, created_at);
create index item_comments_household_idx on public.item_comments (household_id);

create trigger item_comments_set_updated_at
  before update on public.item_comments
  for each row execute function public.set_updated_at();

create function public.item_comments_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  item_household uuid;
begin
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
  -- Un comentario borrado no vuelve.
  if tg_op = 'UPDATE' and old.deleted_at is not null then
    new.deleted_at := old.deleted_at;
  end if;
  return new;
end;
$$;
create trigger item_comments_guard
  before insert or update on public.item_comments
  for each row execute function public.item_comments_guard();

alter table public.item_comments enable row level security;

create policy item_comments_select_member on public.item_comments
  for select to authenticated
  using (public.is_household_member(household_id));

create policy item_comments_insert_member on public.item_comments
  for insert to authenticated
  with check (public.is_household_member(household_id) and author_id = (select auth.uid()));

-- Solo quien lo escribió puede borrarlo.
create policy item_comments_update_author on public.item_comments
  for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));

revoke all on public.item_comments from anon, authenticated;
grant select, insert on public.item_comments to authenticated;
grant update (deleted_at) on public.item_comments to authenticated;

-- ---------------------------------------------------------------- historial
create table public.activity_log (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- Null si la persona eliminó su cuenta: el historial se conserva sin su nombre.
  actor_id uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in (
    'item_added', 'item_bought', 'item_deleted', 'item_restored', 'comment_added', 'store_trip'
  )),
  item_id uuid references public.items (id) on delete set null,
  -- Nombres al momento del hecho: siguen sirviendo aunque el artículo se renombre o se borre.
  item_name text,
  store_id uuid references public.stores (id) on delete set null,
  store_name text,
  created_at timestamptz not null default now()
);
create index activity_log_household_idx on public.activity_log (household_id, created_at desc);

alter table public.activity_log enable row level security;
create policy activity_log_select_member on public.activity_log
  for select to authenticated
  using (public.is_household_member(household_id));
-- Sin permisos de escritura para el cliente: solo los triggers de abajo escriben.
revoke all on public.activity_log from anon, authenticated;
grant select on public.activity_log to authenticated;

create function public.log_activity(
  p_household uuid, p_actor uuid, p_kind text,
  p_item uuid default null, p_item_name text default null,
  p_store uuid default null, p_store_name text default null
) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.activity_log (household_id, actor_id, kind, item_id, item_name, store_id, store_name)
  values (p_household, p_actor, p_kind, p_item, p_item_name, p_store, p_store_name);
$$;
revoke execute on function public.log_activity(uuid, uuid, text, uuid, text, uuid, text)
  from public, anon, authenticated;

create function public.log_item_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.log_activity(new.household_id, new.added_by, 'item_added', new.id, new.name);
  return null;
end;
$$;
create trigger items_log_added
  after insert on public.items
  for each row execute function public.log_item_added();

-- Compró / borró / deshizo el borrado. Quien actúa es el que fijó la política de conflictos
-- (bought_by, deleted_by), que a su vez sale de auth.uid(), nunca de lo que mande el cliente.
-- Limpiar los comprados (borrar lo que ya se compró) no se anota: la compra ya quedó registrada.
create function public.log_item_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'pending' and new.status = 'bought' then
    perform public.log_activity(new.household_id, new.bought_by, 'item_bought', new.id, new.name);
  end if;
  if old.deleted_at is null and new.deleted_at is not null and new.status = 'pending' then
    perform public.log_activity(new.household_id, new.deleted_by, 'item_deleted', new.id, new.name);
  elsif old.deleted_at is not null and new.deleted_at is null then
    perform public.log_activity(new.household_id, (select auth.uid()), 'item_restored', new.id, new.name);
  end if;
  return null;
end;
$$;
create trigger items_log_changes
  after update on public.items
  for each row execute function public.log_item_changes();

create function public.log_comment_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.log_activity(
    new.household_id, new.author_id, 'comment_added', new.item_id,
    (select name from public.items where id = new.item_id));
  return null;
end;
$$;
create trigger item_comments_log_added
  after insert on public.item_comments
  for each row execute function public.log_comment_added();

create function public.log_store_trip()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.log_activity(
    new.household_id, new.user_id, 'store_trip', null, null, new.store_id,
    (select name from public.stores where id = new.store_id));
  return null;
end;
$$;
create trigger store_trips_log
  after insert on public.store_trips
  for each row execute function public.log_store_trip();

-- El historial guarda 90 días: acota lo que se sincroniza al teléfono.
create function public.purge_activity()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.activity_log where created_at < now() - interval '90 days';
$$;
revoke execute on function public.purge_activity() from public, anon, authenticated;
grant execute on function public.purge_activity() to service_role;
select cron.schedule('mandado-purge-activity', '29 3 * * *', 'select public.purge_activity()');

-- ---------------------------------------------------------------- avisos de comentarios
-- Participan en el hilo: quien agregó el artículo y quienes ya comentaron. Se juntan los
-- comentarios seguidos de la misma persona en el mismo artículo (20 s sin nuevos).
alter table public.notification_outbox
  add column comment_id uuid references public.item_comments (id) on delete cascade;

create function public.enqueue_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notification_outbox
    (kind, group_key, household_id, actor_id, item_id, comment_id, quiet_seconds)
  values ('comment', 'comment:' || new.item_id || ':' || new.author_id,
          new.household_id, new.author_id, new.item_id, new.id, 20);
  return null;
end;
$$;
create trigger item_comments_enqueue
  after insert on public.item_comments
  for each row execute function public.enqueue_comment();

-- claim_notifications cambia de forma de salida (item_id, item_name, comment_count,
-- comment_preview) y de destinatarios para los comentarios.
drop function public.claim_notifications(interval);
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
  item_id uuid,
  item_name text,
  item_names text[],
  item_count int,
  comment_count int,
  comment_preview text,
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
           (array_agg(c.item_id order by c.id))[1] as first_item_id,
           array_agg(c.id order by c.id) as event_ids,
           array_agg(c.item_id order by c.id) filter (where c.item_id is not null) as item_ids,
           array_agg(c.comment_id order by c.id) filter (where c.comment_id is not null) as comment_ids
    from claimed c
    group by c.group_key
  )
  select g.kind, g.household_id, h.name, g.actor_id, p.display_name,
         g.store_id, s.name,
         coalesce(pend.n, 0),
         case when g.kind = 'comment' then g.first_item_id end,
         case when g.kind = 'comment' then it.name end,
         coalesce(n.names[1:5], '{}'::text[]),
         coalesce(n.cnt, 0),
         coalesce(cm.cnt, 0),
         cm.preview,
         r.user_id, t.token, g.event_ids
  from g
  join public.households h on h.id = g.household_id
  join public.profiles p on p.id = g.actor_id
  left join public.stores s on s.id = g.store_id
  left join public.items it on it.id = g.first_item_id
  left join lateral (
    select array_agg(i.name order by u.ord) as names, count(*)::int as cnt
    from unnest(g.item_ids) with ordinality as u(id, ord)
    join public.items i on i.id = u.id and i.deleted_at is null
  ) n on g.kind = 'items_added'
  left join lateral (
    select count(*)::int as n
    from public.item_stores x
    join public.items i on i.id = x.item_id
    where x.store_id = g.store_id and x.household_id = g.household_id and x.deleted_at is null
      and i.deleted_at is null and i.status = 'pending'
  ) pend on g.kind = 'store_trip'
  -- Comentarios que siguen sin borrar; la vista previa es la del último.
  left join lateral (
    select count(*)::int as cnt,
           (array_agg(left(c.body, 120) order by u.ord desc))[1] as preview
    from unnest(g.comment_ids) with ordinality as u(id, ord)
    join public.item_comments c on c.id = u.id and c.deleted_at is null
  ) cm on g.kind = 'comment'
  join lateral (
    select m.user_id
    from public.household_members m
    where m.household_id = g.household_id and m.user_id <> g.actor_id
      and (
        g.kind <> 'comment'
        or m.user_id = (select i.added_by from public.items i where i.id = g.first_item_id)
        or exists (
          select 1 from public.item_comments c
          where c.item_id = g.first_item_id and c.author_id = m.user_id and c.deleted_at is null
        )
      )
  ) r on true
  left join public.notification_prefs np on np.id = r.user_id
  join public.push_tokens t on t.user_id = r.user_id
  where (g.kind <> 'items_added' or coalesce(n.cnt, 0) > 0)
    and (g.kind <> 'comment' or (coalesce(cm.cnt, 0) > 0 and it.deleted_at is null))
    and case g.kind
          when 'items_added' then coalesce(np.items_added, true)
          when 'store_trip' then coalesce(np.store_trips, true)
          else coalesce(np.comments, true)
        end;
end;
$$;
revoke execute on function public.claim_notifications(interval) from public, anon, authenticated;
grant execute on function public.claim_notifications(interval) to service_role;

alter publication powersync add table public.item_comments, public.activity_log;

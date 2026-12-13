-- Fase 1 · Quién entró con cada invitación
--
-- Las invitaciones siguen siendo de uso múltiple; el owner ve quién se unió con cada una.
-- Las uniones anteriores a esta migración no quedaron registradas.

create table public.invitation_uses (
  invitation_id uuid not null references public.invitations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (invitation_id, user_id)
);
create index invitation_uses_user_idx on public.invitation_uses (user_id);

-- Sin acceso directo: se escribe en accept_invitation y se lee con list_invitations.
alter table public.invitation_uses enable row level security;
revoke all on public.invitation_uses from anon, authenticated;

create or replace function public.accept_invitation(p_code text)
returns public.accept_invitation_result
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  inv public.invitations;
  recent_failures int;
begin
  if uid is null then
    raise exception 'se requiere sesión' using errcode = '42501';
  end if;

  select count(*) into recent_failures
  from public.invitation_attempts
  where user_id = uid and attempted_at > now() - interval '10 minutes';
  if recent_failures >= 10 then
    return row('rate_limited', null)::public.accept_invitation_result;
  end if;

  select * into inv from public.invitations where code = upper(btrim(p_code));
  if not found then
    insert into public.invitation_attempts (user_id) values (uid);
    return row('invalid', null)::public.accept_invitation_result;
  end if;
  if inv.revoked_at is not null then
    return row('revoked', null)::public.accept_invitation_result;
  end if;
  if inv.expires_at <= now() then
    return row('expired', null)::public.accept_invitation_result;
  end if;

  if public.is_household_member(inv.household_id) then
    return row('already_member', inv.household_id)::public.accept_invitation_result;
  end if;

  insert into public.household_members (household_id, user_id, role)
  values (inv.household_id, uid, 'member');
  -- Si salió y volvió a entrar con el mismo código, queda la fecha más reciente.
  insert into public.invitation_uses (invitation_id, user_id)
  values (inv.id, uid)
  on conflict (invitation_id, user_id) do update set joined_at = now();
  return row('ok', inv.household_id)::public.accept_invitation_result;
end;
$$;

-- Invitaciones vigentes, más las revocadas o vencidas que alguien usó. Vacío si quien
-- pregunta no es owner del hogar.
create function public.list_invitations(p_household_id uuid)
returns table (
  id uuid,
  code text,
  expires_at timestamptz,
  revoked_at timestamptz,
  uses jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.code, i.expires_at, i.revoked_at,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'userId', u.user_id,
            'name', p.display_name,
            'color', p.avatar_color,
            'joinedAt', u.joined_at,
            'isMember', exists (
              select 1 from public.household_members m
              where m.household_id = i.household_id and m.user_id = u.user_id
            )
          )
          order by u.joined_at
        )
        from public.invitation_uses u
        join public.profiles p on p.id = u.user_id
        where u.invitation_id = i.id
      ),
      '[]'::jsonb
    )
  from public.invitations i
  where i.household_id = p_household_id
    and public.is_household_owner(p_household_id)
    and (
      (i.revoked_at is null and i.expires_at > now())
      or exists (select 1 from public.invitation_uses u where u.invitation_id = i.id)
    )
  order by i.created_at desc;
$$;

revoke execute on function public.list_invitations(uuid) from public, anon;
grant execute on function public.list_invitations(uuid) to authenticated;

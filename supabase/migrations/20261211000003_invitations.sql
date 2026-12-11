-- Fase 1 · Invitaciones
--
-- Una invitación es un código de 6 caracteres (alfabeto sin ambiguos) que vale
-- para varias personas hasta que expira (7 días) o el owner la revoca.
-- Todo se hace por RPC SECURITY DEFINER: quien acepta aún no es miembro.

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  revoked_at timestamptz
);
create index invitations_household_idx on public.invitations (household_id);

-- Registro de intentos fallidos para frenar la adivinanza de códigos.
create table public.invitation_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  attempted_at timestamptz not null default now()
);
create index invitation_attempts_user_idx on public.invitation_attempts (user_id, attempted_at);

alter table public.invitations enable row level security;
alter table public.invitation_attempts enable row level security;

-- Solo el owner ve las invitaciones de su hogar. Sin escritura directa.
create policy invitations_select_owner on public.invitations
  for select to authenticated
  using (public.is_household_owner(household_id));

revoke all on public.invitations, public.invitation_attempts from anon, authenticated;
grant select on public.invitations to authenticated;

-- ---------------------------------------------------------------- generación de código

create function public.generate_invitation_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(6);
  result text := '';
begin
  for i in 0..5 loop
    result := result || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
  end loop;
  return result;
end;
$$;

-- ---------------------------------------------------------------- RPC

create function public.create_invitation(p_household_id uuid)
returns public.invitations
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  inv public.invitations;
  attempts int := 0;
begin
  if uid is null or not public.is_household_owner(p_household_id) then
    raise exception 'solo el owner puede invitar' using errcode = '42501';
  end if;
  loop
    begin
      insert into public.invitations (household_id, code, created_by)
      values (p_household_id, public.generate_invitation_code(), uid)
      returning * into inv;
      return inv;
    exception when unique_violation then
      attempts := attempts + 1;
      if attempts >= 5 then raise; end if;
    end;
  end loop;
end;
$$;

create function public.revoke_invitation(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  hid uuid;
begin
  select household_id into hid from public.invitations where id = p_id;
  if hid is null or not public.is_household_owner(hid) then
    raise exception 'solo el owner puede revocar' using errcode = '42501';
  end if;
  update public.invitations set revoked_at = now() where id = p_id and revoked_at is null;
end;
$$;

create type public.accept_invitation_result as (status text, household_id uuid);

-- status: ok | already_member | invalid | expired | revoked | rate_limited
create function public.accept_invitation(p_code text)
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
  return row('ok', inv.household_id)::public.accept_invitation_result;
end;
$$;

revoke execute on function
  public.generate_invitation_code(),
  public.create_invitation(uuid),
  public.revoke_invitation(uuid),
  public.accept_invitation(text)
  from public, anon;
grant execute on function
  public.create_invitation(uuid),
  public.revoke_invitation(uuid),
  public.accept_invitation(text)
  to authenticated;

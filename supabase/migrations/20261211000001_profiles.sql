-- Fase 1 · Perfiles
-- Un perfil por usuario de auth.users, creado automáticamente al registrarse.

create function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  avatar_color text not null check (avatar_color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Paleta fija del avatar (la UI usa la misma lista).
create function public.pick_avatar_color(seed text)
returns text
language sql
immutable
as $$
  select (array[
    '#C2410C', '#B45309', '#4D7C0F', '#047857', '#0E7490', '#1D4ED8',
    '#6D28D9', '#A21CAF', '#BE185D', '#B91C1C', '#475569', '#0F766E'
  ])[1 + (abs(hashtext(seed)) % 12)];
$$;

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  base_name text;
begin
  base_name := coalesce(nullif(btrim(split_part(new.email, '@', 1)), ''), 'Usuario');
  insert into public.profiles (id, display_name, avatar_color)
  values (new.id, left(base_name, 40), public.pick_avatar_color(new.id::text));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;

-- Cada quien lee y edita solo su perfil. La lectura de perfiles de otros miembros
-- del mismo hogar se agrega con la migración de hogares.
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- No hay insert ni delete desde la API: el perfil nace con la cuenta
-- y se borra en cascada con ella.
revoke all on public.profiles from anon;
grant select, update (display_name, avatar_color) on public.profiles to authenticated;

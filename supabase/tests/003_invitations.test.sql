begin;
create extension if not exists pgtap with schema extensions;

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.as_user(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
create function tests.as_anon() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
end $$;
create function tests.as_admin() returns void language plpgsql as $$
begin reset role; end $$;
grant execute on all functions in schema tests to anon, authenticated;

select plan(21);

insert into auth.users (id, email, instance_id, aud, role)
select u.id, u.email, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'
from (values
  ('00000000-0000-0000-0000-0000000000a1'::uuid, 'ana@example.com'),   -- owner
  ('00000000-0000-0000-0000-0000000000b2'::uuid, 'beto@example.com'),  -- miembro
  ('00000000-0000-0000-0000-0000000000c3'::uuid, 'carla@example.com'), -- ajena
  ('00000000-0000-0000-0000-0000000000d4'::uuid, 'diego@example.com')  -- ajeno
) as u(id, email);

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select public.create_household('Familia', 'Casa', '11111111-1111-1111-1111-111111111111');
select tests.as_admin();
insert into public.household_members (household_id, user_id, role)
values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000b2', 'member');

-- Creación
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
create temp table inv as
  select * from public.create_invitation('11111111-1111-1111-1111-111111111111');
grant select on inv to authenticated, anon;

select matches((select code from inv), '^[A-HJ-NP-Z2-9]{6}$', 'el código tiene 6 caracteres del alfabeto sin ambiguos');
select ok((select expires_at from inv) between now() + interval '6 days 23 hours' and now() + interval '7 days 1 hour',
  'expira a los 7 días');
select is((select count(*)::int from public.invitations), 1, 'el owner ve su invitación');

select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select throws_ok(
  $$ select public.create_invitation('11111111-1111-1111-1111-111111111111') $$,
  '42501', null, 'un miembro no puede crear invitaciones');
select is((select count(*)::int from public.invitations), 0, 'un miembro no ve invitaciones');

select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select throws_ok(
  $$ select public.create_invitation('11111111-1111-1111-1111-111111111111') $$,
  '42501', null, 'una persona ajena no puede crear invitaciones');
select throws_ok(
  $$ insert into public.invitations (household_id, code, created_by)
     values ('11111111-1111-1111-1111-111111111111', 'AAAAAA', auth.uid()) $$,
  '42501', null, 'no hay inserción directa en invitations');

-- Aceptar
select is(
  (select status from public.accept_invitation((select lower(code) from inv))),
  'ok', 'Carla acepta con el código (sin importar mayúsculas)');
select is(
  (select role from public.household_members
   where user_id = auth.uid() and household_id = '11111111-1111-1111-1111-111111111111'),
  'member', 'Carla queda como member');
select is((select count(*)::int from public.households), 1, 'Carla ya ve el hogar');
select is(
  (select status from public.accept_invitation((select code from inv))),
  'already_member', 'aceptar de nuevo no duplica');

select tests.as_user('00000000-0000-0000-0000-0000000000d4');
select is(
  (select status from public.accept_invitation((select code from inv))),
  'ok', 'el código sirve para más de una persona');

-- Inválido
select is((select status from public.accept_invitation('ZZZZZZ')), 'invalid', 'código inexistente');

-- Expirada
select tests.as_admin();
update public.invitations set expires_at = now() - interval '1 second';
insert into auth.users (id, email, instance_id, aud, role)
values ('00000000-0000-0000-0000-0000000000e5', 'eva@example.com',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
select tests.as_user('00000000-0000-0000-0000-0000000000e5');
select is(
  (select status from public.accept_invitation((select code from inv))),
  'expired', 'una invitación expirada no se acepta');
select is((select count(*)::int from public.households), 0, 'Eva sigue sin acceso');

-- Revocada
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select tests.as_admin();
update public.invitations set expires_at = now() + interval '7 days';
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select throws_ok(
  $$ select public.revoke_invitation((select id from inv)) $$,
  '42501', null, 'un miembro no puede revocar');
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$ select public.revoke_invitation((select id from inv)) $$, 'el owner revoca');
select tests.as_user('00000000-0000-0000-0000-0000000000e5');
select is(
  (select status from public.accept_invitation((select code from inv))),
  'revoked', 'una invitación revocada no se acepta');

-- Límite de intentos: 10 fallos y luego se bloquea, incluso con un código bueno.
select tests.as_admin();
update public.invitations set revoked_at = null;
select tests.as_user('00000000-0000-0000-0000-0000000000e5');
select public.accept_invitation('ZZZZZ' || chr(65 + i)) from generate_series(0, 9) as i;
select is(
  (select status from public.accept_invitation((select code from inv))),
  'rate_limited', 'tras 10 intentos fallidos se bloquea');

-- Sin sesión
select tests.as_anon();
select throws_ok($$ select public.accept_invitation('ABCDEF') $$, '42501', null, 'anon no acepta invitaciones');
select throws_ok($$ select * from public.invitations $$, '42501', null, 'anon no lee invitaciones');

select * from finish();
rollback;

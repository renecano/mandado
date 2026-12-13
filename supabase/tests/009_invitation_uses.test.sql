-- El owner ve quién entró con cada invitación; nadie más.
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
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
end $$;
create function tests.as_admin() returns void language plpgsql as $$
begin reset role; end $$;
grant execute on all functions in schema tests to anon, authenticated;

select plan(13);

insert into auth.users (id, email, instance_id, aud, role)
select u.id, u.email, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'
from (values
  ('00000000-0000-0000-0000-0000000000a1'::uuid, 'ana@example.com'),
  ('00000000-0000-0000-0000-0000000000b2'::uuid, 'beto@example.com'),
  ('00000000-0000-0000-0000-0000000000c3'::uuid, 'carla@example.com')
) as u(id, email);

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select public.create_household('Familia', 'Casa', '11111111-1111-1111-1111-111111111111');
create temp table inv1 as
  select id, code from public.create_invitation('11111111-1111-1111-1111-111111111111');
create temp table inv2 as
  select id, code from public.create_invitation('11111111-1111-1111-1111-111111111111');
grant select on inv1, inv2 to authenticated;

-- Beto entra con la primera y Carla con la segunda.
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select is((public.accept_invitation((select code from inv1))).status, 'ok', 'Beto entra');
select is(
  (public.accept_invitation((select code from inv2))).status,
  'already_member', 'reusar otro código siendo miembro no cuenta como entrada');
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select is((public.accept_invitation((select code from inv2))).status, 'ok', 'Carla entra');

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select is(
  (select jsonb_path_query_array(uses, '$[*].userId') from public.list_invitations(
     '11111111-1111-1111-1111-111111111111') where id = (select id from inv1)),
  '["00000000-0000-0000-0000-0000000000b2"]'::jsonb, 'la primera la usó solo Beto');
select is(
  (select jsonb_path_query_array(uses, '$[*].userId') from public.list_invitations(
     '11111111-1111-1111-1111-111111111111') where id = (select id from inv2)),
  '["00000000-0000-0000-0000-0000000000c3"]'::jsonb, 'la segunda la usó solo Carla');

-- Revocada o con personas que ya salieron: el registro sigue visible.
select public.revoke_invitation((select id from inv1));
select public.revoke_invitation((select id from inv2));
select tests.as_admin();
delete from public.household_members where user_id = '00000000-0000-0000-0000-0000000000c3';
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select is(
  (select count(*) from public.list_invitations('11111111-1111-1111-1111-111111111111')),
  2::bigint, 'las revocadas que se usaron siguen listadas');
select is(
  (select uses -> 0 ->> 'isMember' from public.list_invitations(
     '11111111-1111-1111-1111-111111111111') where id = (select id from inv2)),
  'false', 'se indica que Carla ya no está');

-- Una revocada que nadie usó no aparece.
create temp table inv3 as
  select id from public.create_invitation('11111111-1111-1111-1111-111111111111');
select public.revoke_invitation((select id from inv3));
select is(
  (select count(*) from public.list_invitations('11111111-1111-1111-1111-111111111111')),
  2::bigint, 'revocada sin usos: oculta');

-- Solo el owner.
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select is(
  (select count(*) from public.list_invitations('11111111-1111-1111-1111-111111111111')),
  0::bigint, 'un miembro que no es owner no ve nada');
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select is(
  (select count(*) from public.list_invitations('11111111-1111-1111-1111-111111111111')),
  0::bigint, 'una persona ajena no ve nada');
select throws_ok(
  $$ select * from public.invitation_uses $$, '42501', null, 'la tabla no se lee directamente');
select throws_ok(
  $$ insert into public.invitation_uses (invitation_id, user_id)
     values (gen_random_uuid(), auth.uid()) $$,
  '42501', null, 'ni se escribe');
select tests.as_anon();
select throws_ok(
  $$ select * from public.list_invitations('11111111-1111-1111-1111-111111111111') $$,
  '42501', null, 'sin sesión no se puede');

select * from finish();
rollback;

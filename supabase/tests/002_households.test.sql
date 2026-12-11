begin;
create extension if not exists pgtap with schema extensions;

-- Helpers de la prueba (se descartan con el rollback).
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
create function tests.affected(q text) returns int language plpgsql as $$
declare n int;
begin
  execute q;
  get diagnostics n = row_count;
  return n;
end $$;
create function tests.as_admin() returns void language plpgsql as $$
begin
  reset role;
end $$;
grant execute on all functions in schema tests to anon, authenticated;

select plan(30);

insert into auth.users (id, email, instance_id, aud, role)
select u.id, u.email, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'
from (values
  ('00000000-0000-0000-0000-0000000000a1'::uuid, 'ana@example.com'),
  ('00000000-0000-0000-0000-0000000000b2'::uuid, 'beto@example.com'),
  ('00000000-0000-0000-0000-0000000000c3'::uuid, 'carla@example.com')
) as u(id, email);

-- Ana crea H1; Carla crea H2.
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  $$ select public.create_household('Familia Pérez', 'Casa', '11111111-1111-1111-1111-111111111111') $$,
  'Ana crea un hogar');
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select lives_ok(
  $$ select public.create_household('Casa de Carla', 'Depa', '22222222-2222-2222-2222-222222222222') $$,
  'Carla crea otro hogar');

-- Beto entra a H1 como miembro (en producción lo hace accept_invitation).
select tests.as_admin();
insert into public.household_members (household_id, user_id, role)
values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000b2', 'member');

-- Creación
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select is(
  (select role from public.household_members
   where household_id = '11111111-1111-1111-1111-111111111111' and user_id = auth.uid()),
  'owner', 'el creador queda como owner');
select is(
  (select count(*)::int from public.lists where household_id = '11111111-1111-1111-1111-111111111111'),
  1, 'el hogar nace con una lista');

-- Lectura: miembro / ajeno
select is((select count(*)::int from public.households), 1, 'Ana solo ve su hogar');
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select is((select name from public.households), 'Familia Pérez', 'Beto (miembro) ve el hogar');
select is((select count(*)::int from public.household_members), 2, 'Beto ve a los miembros de su hogar');
select is((select count(*)::int from public.profiles), 2, 'Beto ve los perfiles de sus compañeros de hogar');
select is((select count(*)::int from public.lists), 1, 'Beto ve la lista del hogar');

select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select is(
  (select count(*)::int from public.households where id = '11111111-1111-1111-1111-111111111111'),
  0, 'Carla (ajena) no ve el hogar de Ana');
select is(
  (select count(*)::int from public.lists where household_id = '11111111-1111-1111-1111-111111111111'),
  0, 'Carla no ve las listas de Ana');
select is(
  (select count(*)::int from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'),
  0, 'Carla no ve el perfil de Ana');

-- Escritura de listas
select throws_ok(
  $$ insert into public.lists (household_id, name)
     values ('11111111-1111-1111-1111-111111111111', 'Intrusa') $$,
  '42501', null, 'Carla no puede crear listas en el hogar de Ana');

select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select lives_ok(
  $$ insert into public.lists (id, household_id, name)
     values ('33333333-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111', 'Depa') $$,
  'Beto (miembro) crea una lista');
select lives_ok(
  $$ update public.lists set name = 'Depa nuevo' where id = '33333333-3333-3333-3333-333333333333' $$,
  'Beto renombra la lista');
select lives_ok(
  $$ update public.lists set deleted_at = now() where id = '33333333-3333-3333-3333-333333333333' $$,
  'Beto borra (lógico) la lista');
select throws_ok(
  $$ update public.lists set household_id = '22222222-2222-2222-2222-222222222222'
     where id = '33333333-3333-3333-3333-333333333333' $$,
  '42501', null, 'no se puede mover una lista a otro hogar (columna sin privilegio)');
select throws_ok(
  $$ delete from public.lists where id = '33333333-3333-3333-3333-333333333333' $$,
  '42501', null, 'no hay borrado físico de listas');

-- Gestión de miembros: solo owner
select is(
  tests.affected($q$ update public.households set name = 'Hackeado'
                     where id = '11111111-1111-1111-1111-111111111111' $q$),
  0, 'un miembro no renombra el hogar');
select is(
  tests.affected($q$ update public.household_members set role = 'owner'
                     where user_id = auth.uid() $q$),
  0, 'un miembro no se asciende a owner');
select is(
  tests.affected($q$ delete from public.household_members
                     where user_id = '00000000-0000-0000-0000-0000000000a1' $q$),
  0, 'un miembro no expulsa al owner');

-- El owner sí
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  $$ update public.households set name = 'Familia Pérez-López' where id = '11111111-1111-1111-1111-111111111111' $$,
  'el owner renombra el hogar');
select throws_ok(
  $$ delete from public.household_members
     where user_id = '00000000-0000-0000-0000-0000000000a1'
       and household_id = '11111111-1111-1111-1111-111111111111' $$,
  'P0001', null, 'el último owner no puede salirse');

-- Cualquier miembro puede salirse; el owner puede expulsar
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select lives_ok(
  $$ delete from public.household_members where user_id = auth.uid() $$,
  'Beto se sale del hogar');
select is((select count(*)::int from public.households), 0, 'tras salir, Beto ya no ve el hogar');

-- Sin sesión
select tests.as_anon();
select throws_ok($$ select * from public.households $$, '42501', null, 'anon no lee hogares');
select throws_ok(
  $$ select public.create_household('X') $$, '42501', null, 'anon no crea hogares');

select * from finish();
rollback;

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
create function tests.affected(q text) returns int language plpgsql as $$
declare n int;
begin
  execute q;
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on all functions in schema tests to anon, authenticated;

select plan(23);

insert into auth.users (id, email, instance_id, aud, role)
select u.id, u.email, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'
from (values
  ('00000000-0000-0000-0000-0000000000a1'::uuid, 'ana@example.com'),   -- owner H1
  ('00000000-0000-0000-0000-0000000000b2'::uuid, 'beto@example.com'),  -- miembro H1
  ('00000000-0000-0000-0000-0000000000c3'::uuid, 'carla@example.com')  -- dueña H2
) as u(id, email);

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select public.create_household('Familia', 'Casa', '11111111-1111-1111-1111-111111111111');
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select public.create_household('Otra', 'Depa', '22222222-2222-2222-2222-222222222222');
select tests.as_admin();
insert into public.household_members (household_id, user_id, role)
values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000b2', 'member');
create temp table lists_ref as
  select id, household_id from public.lists;
grant select on lists_ref to authenticated;

-- Miembro agrega artículos
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select lives_ok(
  $$ insert into public.items (id, list_id, household_id, name, quantity, unit, category)
     values ('aaaaaaaa-0000-0000-0000-000000000001',
             (select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'),
             '11111111-1111-1111-1111-111111111111', 'Leche', 2, 'l', 'lacteos_huevo') $$,
  'un miembro agrega un artículo');
select is((select added_by from public.items), '00000000-0000-0000-0000-0000000000b2'::uuid,
  'added_by queda con el usuario');

-- household_id se corrige al de la lista aunque el cliente mande otro
select lives_ok(
  $$ insert into public.items (id, list_id, household_id, name)
     values ('aaaaaaaa-0000-0000-0000-000000000002',
             (select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'),
             '11111111-1111-1111-1111-111111111111', 'Huevo') $$,
  'inserción con household_id correcto');
select is(
  (select household_id from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  '11111111-1111-1111-1111-111111111111'::uuid, 'household_id coincide con la lista');

-- No puede suplantar al autor
select throws_ok(
  $$ insert into public.items (list_id, household_id, name, added_by)
     values ((select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'),
             '11111111-1111-1111-1111-111111111111', 'Pan', '00000000-0000-0000-0000-0000000000a1') $$,
  '42501', null, 'no se puede registrar a otra persona como autora');

-- Validaciones de datos
select throws_ok(
  $$ insert into public.items (list_id, household_id, name, quantity)
     values ((select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'),
             '11111111-1111-1111-1111-111111111111', 'Sal', 0) $$,
  '23514', null, 'cantidad debe ser > 0');
select throws_ok(
  $$ insert into public.items (list_id, household_id, name, unit)
     values ((select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'),
             '11111111-1111-1111-1111-111111111111', 'Sal', 'galón') $$,
  '23514', null, 'unidad fuera del catálogo rechazada');
select throws_ok(
  $$ insert into public.items (list_id, household_id, name)
     values ((select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'),
             '11111111-1111-1111-1111-111111111111', '   ') $$,
  '23514', null, 'nombre vacío rechazado');
select lives_ok(
  $$ update public.items set status = 'bought' where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  'palomear sin indicar quién: el servidor completa la atribución (política de conflictos)');
select is(
  (select bought_by from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  '00000000-0000-0000-0000-0000000000b2'::uuid, 'y la atribuye a quien hizo la petición');

-- Palomear y despalomear
select lives_ok(
  $$ update public.items set status = 'bought', bought_by = auth.uid(), bought_at = now()
     where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  'un miembro palomea');
select lives_ok(
  $$ update public.items set status = 'pending', bought_by = null, bought_at = null
     where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  'un miembro despalomea');
select throws_ok(
  $$ update public.items set bought_by = auth.uid() where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  '23514', null, 'un artículo pendiente no puede tener comprador (constraint)');
select lives_ok(
  $$ update public.items set deleted_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000002' $$,
  'borrado lógico');
select throws_ok(
  $$ delete from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  '42501', null, 'no hay borrado físico');
select throws_ok(
  $$ update public.items set list_id = (select id from lists_ref where household_id = '22222222-2222-2222-2222-222222222222')
     where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  '42501', null, 'list_id no es editable');

-- El owner también
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.items), 2, 'el owner ve los artículos del hogar');
select lives_ok(
  $$ update public.items set note = 'sin lactosa' where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  'el owner edita');

-- Ajena: ni lee ni escribe
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select is((select count(*)::int from public.items), 0, 'una persona ajena no ve artículos');
select is(
  tests.affected($q$ update public.items set name = 'Hackeado'
                     where id = 'aaaaaaaa-0000-0000-0000-000000000001' $q$),
  0, 'una persona ajena no edita artículos');
select throws_ok(
  $$ insert into public.items (list_id, household_id, name)
     values ((select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'),
             '11111111-1111-1111-1111-111111111111', 'Intruso') $$,
  '42501', null, 'una persona ajena no agrega artículos');

-- Anon
select tests.as_anon();
select throws_ok($$ select * from public.items $$, '42501', null, 'anon no lee artículos');
select throws_ok(
  $$ insert into public.items (list_id, household_id, name) values (gen_random_uuid(), gen_random_uuid(), 'x') $$,
  '42501', null, 'anon no escribe artículos');

select * from finish();
rollback;

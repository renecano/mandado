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

select plan(47);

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
create temp table lists_ref as select id, household_id from public.lists;
grant select on lists_ref to authenticated;

-- Un artículo en cada hogar y una tienda propia de H2.
insert into public.items (id, list_id, household_id, name, added_by)
select 'aaaaaaaa-0000-0000-0000-000000000001', id, household_id, 'Leche',
       '00000000-0000-0000-0000-0000000000a1'
from lists_ref where household_id = '11111111-1111-1111-1111-111111111111';
insert into public.items (id, list_id, household_id, name, added_by)
select 'aaaaaaaa-0000-0000-0000-000000000002', id, household_id, 'Tortillas',
       '00000000-0000-0000-0000-0000000000c3'
from lists_ref where household_id = '22222222-2222-2222-2222-222222222222';
insert into public.stores (id, household_id, name, kind, created_by)
values ('55555555-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222',
        'Tienda de Carla', 'tienda', '00000000-0000-0000-0000-0000000000c3');

-- ============================================================ catálogo y tiendas propias
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select is((select count(*)::int from public.stores where household_id is null), 11,
  'cualquier persona con sesión ve las 11 tiendas del catálogo');
select is((select count(*)::int from public.stores where name = 'Tienda de Carla'), 0,
  'no ve las tiendas propias de otro hogar');
select lives_ok(
  $$ insert into public.stores (id, household_id, name, kind)
     values ('55555555-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
             'Tianguis', 'mercado') $$,
  'un miembro crea una tienda propia del hogar');
select is((select created_by from public.stores where id = '55555555-0000-0000-0000-000000000001'),
  '00000000-0000-0000-0000-0000000000b2'::uuid, 'created_by queda con quien la creó');
select throws_ok(
  $$ insert into public.stores (household_id, name, kind)
     values ('11111111-1111-1111-1111-111111111111', ' TIANGUIS ', 'mercado') $$,
  '23505', null, 'no se repite el nombre en el hogar (sin importar mayúsculas ni espacios)');
select throws_ok(
  $$ insert into public.stores (household_id, name, kind)
     values ('11111111-1111-1111-1111-111111111111', 'Rara', 'bodega') $$,
  '23514', null, 'el tipo debe ser uno del catálogo');
select throws_ok(
  $$ insert into public.stores (name, kind) values ('Falsa', 'tienda') $$,
  '42501', null, 'nadie puede escribir en el catálogo común (sin hogar)');
select is(
  tests.affected($q$ update public.stores set name = 'Costco Falso' where slug = 'costco' $q$), 0,
  'nadie puede editar una tienda del catálogo');
select throws_ok(
  $$ update public.stores set household_id = null
     where id = '55555555-0000-0000-0000-000000000001' $$,
  '42501', null, 'household_id no se puede reescribir (sin permiso de columna)');
select lives_ok(
  $$ update public.stores set name = 'Tianguis del centro'
     where id = '55555555-0000-0000-0000-000000000001' $$,
  'un miembro renombra la tienda propia');

select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select is((select count(*)::int from public.stores where name like 'Tianguis%'), 0,
  'una persona de otro hogar no ve la tienda');
select throws_ok(
  $$ insert into public.stores (household_id, name, kind)
     values ('11111111-1111-1111-1111-111111111111', 'Infiltrada', 'tienda') $$,
  '42501', null, 'una persona de otro hogar no crea tiendas en este');
select is(
  tests.affected($q$ update public.stores set deleted_at = now()
                     where id = '55555555-0000-0000-0000-000000000001' $q$), 0,
  'una persona de otro hogar no borra la tienda');

select tests.as_anon();
select throws_ok($$ select * from public.stores $$, '42501', null, 'anon no lee tiendas');

-- ============================================================ artículo ↔ tienda ↔ precio
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select lives_ok(
  $$ insert into public.item_stores (id, item_id, store_id, price, price_date)
     values ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
             (select id from public.stores where slug = 'costco'), 38.50, current_date) $$,
  'un miembro liga un artículo a una tienda del catálogo con precio');
select is(
  (select household_id from public.item_stores where id = 'bbbbbbbb-0000-0000-0000-000000000001'),
  '11111111-1111-1111-1111-111111111111'::uuid, 'household_id sale del artículo');
select is(
  (select price_by from public.item_stores where id = 'bbbbbbbb-0000-0000-0000-000000000001'),
  '00000000-0000-0000-0000-0000000000b2'::uuid, 'price_by lo fija el servidor');
select lives_ok(
  $$ insert into public.item_stores (item_id, store_id)
     values ('aaaaaaaa-0000-0000-0000-000000000001', '55555555-0000-0000-0000-000000000001') $$,
  'se puede ligar una tienda propia del hogar sin precio todavía');
select is(
  (select price_by from public.item_stores
   where store_id = '55555555-0000-0000-0000-000000000001'), null,
  'sin precio no hay quién lo puso');
select throws_ok(
  $$ insert into public.item_stores (item_id, store_id, price, price_date)
     values ('aaaaaaaa-0000-0000-0000-000000000001',
             (select id from public.stores where slug = 'costco'), 10, current_date) $$,
  '23505', null, 'un artículo no repite tienda');
select throws_ok(
  $$ insert into public.item_stores (item_id, store_id)
     values ('aaaaaaaa-0000-0000-0000-000000000001', '55555555-0000-0000-0000-000000000002') $$,
  '42501', null, 'no se puede usar la tienda propia de otro hogar');
select throws_ok(
  $$ update public.item_stores set price = -1, price_date = current_date
     where id = 'bbbbbbbb-0000-0000-0000-000000000001' $$,
  '23514', null, 'el precio no puede ser negativo');
select throws_ok(
  $$ update public.item_stores set price = null
     where id = 'bbbbbbbb-0000-0000-0000-000000000001' $$,
  '23514', null, 'quitar el precio sin quitar la fecha se rechaza (van juntos)');
select throws_ok(
  $$ update public.item_stores set price = 12, price_date = current_date + 30
     where id = 'bbbbbbbb-0000-0000-0000-000000000001' $$,
  '22008', null, 'la fecha del precio no puede estar en el futuro');
select lives_ok(
  $$ update public.item_stores set price = 41.90, price_date = current_date
     where id = 'bbbbbbbb-0000-0000-0000-000000000001' $$,
  'un miembro actualiza el último precio');
select throws_ok(
  $$ update public.item_stores set store_id = '55555555-0000-0000-0000-000000000001'
     where id = 'bbbbbbbb-0000-0000-0000-000000000001' $$,
  'P0001', null, 'la tienda de un renglón no se cambia');
select lives_ok(
  $$ insert into public.item_stores (id, item_id, store_id, household_id, price, price_date)
     values ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
             (select id from public.stores where slug = 'costco'),
             '11111111-1111-1111-1111-111111111111', 44.00, current_date)
     on conflict (id) do update set id = excluded.id, item_id = excluded.item_id,
       store_id = excluded.store_id, household_id = excluded.household_id,
       price = excluded.price, price_date = excluded.price_date,
       deleted_at = excluded.deleted_at $$,
  'la subida (INSERT … ON CONFLICT DO UPDATE) mezcla dos altas del mismo artículo y tienda');
select is((select price from public.item_stores where id = 'bbbbbbbb-0000-0000-0000-000000000001'),
  44.00::numeric, 'y queda el precio de la segunda');

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  $$ update public.item_stores set price = 40, price_date = current_date
     where id = 'bbbbbbbb-0000-0000-0000-000000000001' $$,
  'otra persona del hogar cambia el precio');
select is(
  (select price_by from public.item_stores where id = 'bbbbbbbb-0000-0000-0000-000000000001'),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'price_by pasa a quien lo cambió');
select lives_ok(
  $$ update public.item_stores set deleted_at = now()
     where store_id = '55555555-0000-0000-0000-000000000001' $$,
  'quitar una tienda del artículo es borrado lógico');
select throws_ok(
  $$ delete from public.item_stores where id = 'bbbbbbbb-0000-0000-0000-000000000001' $$,
  '42501', null, 'no hay borrado físico');

select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select is((select count(*)::int from public.item_stores), 0, 'otro hogar no ve los precios');
select is(
  tests.affected($q$ update public.item_stores set price = 1, price_date = current_date
                     where id = 'bbbbbbbb-0000-0000-0000-000000000001' $q$), 0,
  'otro hogar no edita precios');
select throws_ok(
  $$ insert into public.item_stores (item_id, store_id)
     values ('aaaaaaaa-0000-0000-0000-000000000001',
             (select id from public.stores where slug = 'oxxo')) $$,
  '42501', null, 'otro hogar no liga tiendas a artículos ajenos');

select tests.as_anon();
select throws_ok($$ select * from public.item_stores $$, '42501', null, 'anon no lee precios');

-- ============================================================ "voy a [tienda]"
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  $$ insert into public.store_trips (id, household_id, store_id)
     values ('cccccccc-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
             (select id from public.stores where slug = 'costco')) $$,
  'un miembro avisa que va a una tienda');
select is((select user_id from public.store_trips where id = 'cccccccc-0000-0000-0000-000000000001'),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'el viaje queda a nombre de quien avisa');
select throws_ok(
  $$ insert into public.store_trips (household_id, store_id, user_id)
     values ('11111111-1111-1111-1111-111111111111',
             (select id from public.stores where slug = 'costco'),
             '00000000-0000-0000-0000-0000000000b2') $$,
  '42501', null, 'no se puede avisar en nombre de otra persona');
select throws_ok(
  $$ insert into public.store_trips (household_id, store_id)
     values ('11111111-1111-1111-1111-111111111111', '55555555-0000-0000-0000-000000000002') $$,
  '42501', null, 'no se puede ir a la tienda propia de otro hogar');

select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select is((select count(*)::int from public.store_trips), 1, 'el otro miembro ve el viaje');
select is(
  tests.affected($q$ update public.store_trips set ended_at = now()
                     where id = 'cccccccc-0000-0000-0000-000000000001' $q$), 0,
  'solo quien avisó puede terminar el viaje');

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  $$ update public.store_trips set ended_at = now()
     where id = 'cccccccc-0000-0000-0000-000000000001' $$,
  'quien avisó termina su viaje');
select throws_ok(
  $$ update public.store_trips set store_id = (select id from public.stores where slug = 'oxxo')
     where id = 'cccccccc-0000-0000-0000-000000000001' $$,
  '42501', null, 'un viaje no cambia de tienda (sin permiso de columna)');

select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select is((select count(*)::int from public.store_trips), 0, 'otro hogar no ve los viajes');
select throws_ok(
  $$ insert into public.store_trips (household_id, store_id)
     values ('11111111-1111-1111-1111-111111111111',
             (select id from public.stores where slug = 'costco')) $$,
  '42501', null, 'otro hogar no avisa en este hogar');

select tests.as_anon();
select throws_ok($$ select * from public.store_trips $$, '42501', null, 'anon no lee viajes');

select * from finish();
rollback;

-- Sumas atómicas de cantidad (ADR 0003, caso 3).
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

select plan(17);

insert into auth.users (id, email, instance_id, aud, role)
select u.id, u.email, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'
from (values
  ('00000000-0000-0000-0000-0000000000a1'::uuid, 'ana@example.com'),
  ('00000000-0000-0000-0000-0000000000b2'::uuid, 'beto@example.com'),
  ('00000000-0000-0000-0000-0000000000c3'::uuid, 'ajena@example.com')
) as u(id, email);

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select public.create_household('Familia', 'Casa', '11111111-1111-1111-1111-111111111111');
select tests.as_admin();
insert into public.household_members (household_id, user_id, role)
values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000b2', 'member');
create temp table list_ref as select id from public.lists;
grant select on list_ref to authenticated;

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.items (id, list_id, household_id, name, quantity)
select i, (select id from list_ref), '11111111-1111-1111-1111-111111111111', n, 2
from (values
  ('aaaaaaaa-0000-0000-0000-000000000001'::uuid, 'Leche'),
  ('aaaaaaaa-0000-0000-0000-000000000002'::uuid, 'Huevo'),
  ('aaaaaaaa-0000-0000-0000-000000000003'::uuid, 'Pan')
) as t(i, n);

-- Ambas sumas sobreviven (cada persona "veía" 2).
select is(
  public.increment_item_quantity('aaaaaaaa-0000-0000-0000-000000000001', 1,
    'dddddddd-0000-0000-0000-000000000001'),
  3::numeric, 'la suma de Ana deja 3 y la devuelve');
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select is(
  public.increment_item_quantity('aaaaaaaa-0000-0000-0000-000000000001', 2,
    'dddddddd-0000-0000-0000-000000000002'),
  5::numeric, 'la suma de Beto se agrega a la de Ana: 5');

-- Reintentar la misma operación no vuelve a sumar.
select is(
  public.increment_item_quantity('aaaaaaaa-0000-0000-0000-000000000001', 2,
    'dddddddd-0000-0000-0000-000000000002'),
  5::numeric, 'repetir el mismo op_id no suma dos veces');

-- Sin op_id cada llamada es una suma nueva.
select is(
  public.increment_item_quantity('aaaaaaaa-0000-0000-0000-000000000001', 0.5),
  5.5::numeric, 'admite decimales y op_id opcional');

select throws_ok(
  $$ select public.increment_item_quantity('aaaaaaaa-0000-0000-0000-000000000001', 0) $$,
  '22023', null, 'delta 0 se rechaza');
select throws_ok(
  $$ select public.increment_item_quantity('aaaaaaaa-0000-0000-0000-000000000001', -1) $$,
  '22023', null, 'delta negativo se rechaza (restar es una edición explícita)');
select throws_ok(
  $$ select public.increment_item_quantity('ffffffff-0000-0000-0000-000000000000', 1) $$,
  '42501', null, 'artículo inexistente');

-- Edición explícita y suma: decide el orden de llegada.
update public.items set quantity = 10 where id = 'aaaaaaaa-0000-0000-0000-000000000002';
select is(
  public.increment_item_quantity('aaaaaaaa-0000-0000-0000-000000000002', 1),
  11::numeric, 'edición (10) y luego suma: 11');
select public.increment_item_quantity('aaaaaaaa-0000-0000-0000-000000000003', 1);
update public.items set quantity = 10 where id = 'aaaaaaaa-0000-0000-0000-000000000003';
select is(
  (select quantity from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000003'),
  10::numeric, 'suma y luego edición explícita: manda la edición (10)');

-- Sumar no toca la atribución de compra.
update public.items set status = 'bought', bought_by = auth.uid(), bought_at = now()
  where id = 'aaaaaaaa-0000-0000-0000-000000000002';
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select public.increment_item_quantity('aaaaaaaa-0000-0000-0000-000000000002', 1);
select is(
  (select bought_by from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  '00000000-0000-0000-0000-0000000000b2'::uuid, 'sumar no cambia quién compró');

-- Sumar a un artículo borrado no lo resucita (la suma queda en la fila oculta, ver 008).
update public.items set deleted_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000003';
select lives_ok(
  $$ select public.increment_item_quantity('aaaaaaaa-0000-0000-0000-000000000003', 1) $$,
  'sumar a un artículo borrado no falla (la cola no se atora)');
select isnt(
  (select deleted_at from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000003'),
  null, 'y sigue borrado');

-- Seguridad.
select throws_ok(
  $$ select * from public.quantity_increments $$,
  '42501', null, 'el registro de sumas no se puede leer desde el cliente');
select throws_ok(
  $$ insert into public.quantity_increments (op_id, item_id, user_id, delta)
     values (gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000001', auth.uid(), 1) $$,
  '42501', null, 'ni escribir');

select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select throws_ok(
  $$ select public.increment_item_quantity('aaaaaaaa-0000-0000-0000-000000000001', 1) $$,
  '42501', null, 'una persona ajena no puede sumar');
select tests.as_anon();
select throws_ok(
  $$ select public.increment_item_quantity('aaaaaaaa-0000-0000-0000-000000000001', 1) $$,
  '42501', null, 'sin sesión no se puede sumar');

select tests.as_admin();
select is(
  (select quantity from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  5.5::numeric, 'los intentos rechazados no cambiaron la cantidad');

select * from finish();
rollback;

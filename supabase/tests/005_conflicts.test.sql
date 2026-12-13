-- ADR 0003: los tres escenarios de conflicto, aplicados en ambos órdenes de llegada.
-- Cada "cliente" sube un UPDATE con solo las columnas que cambió (como PowerSync).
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
create function tests.as_admin() returns void language plpgsql as $$
begin reset role; end $$;
grant execute on all functions in schema tests to authenticated;

select plan(21);

insert into auth.users (id, email, instance_id, aud, role)
select u.id, u.email, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'
from (values
  ('00000000-0000-0000-0000-0000000000a1'::uuid, 'ana@example.com'),
  ('00000000-0000-0000-0000-0000000000b2'::uuid, 'beto@example.com')
) as u(id, email);

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select public.create_household('Familia', 'Casa', '11111111-1111-1111-1111-111111111111');
select tests.as_admin();
insert into public.household_members (household_id, user_id, role)
values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000b2', 'member');
create temp table list_ref as select id from public.lists;
grant select on list_ref to authenticated;

-- Tres artículos pendientes con id fijo por escenario (creados por Ana).
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.items (id, list_id, household_id, name, quantity) select
  i, (select id from list_ref), '11111111-1111-1111-1111-111111111111', n, 2
from (values
  ('aaaaaaaa-0000-0000-0000-000000000001'::uuid, 'Leche A'),
  ('aaaaaaaa-0000-0000-0000-000000000002'::uuid, 'Leche B'),
  ('aaaaaaaa-0000-0000-0000-000000000003'::uuid, 'Huevo A'),
  ('aaaaaaaa-0000-0000-0000-000000000004'::uuid, 'Huevo B'),
  ('aaaaaaaa-0000-0000-0000-000000000005'::uuid, 'Pan A'),
  ('aaaaaaaa-0000-0000-0000-000000000006'::uuid, 'Pan B'),
  ('aaaaaaaa-0000-0000-0000-000000000007'::uuid, 'Sal')
) as t(i, n);

-- ============ Escenario 1: dos personas palomean el mismo artículo sin conexión ============
-- Orden de llegada: Ana primero, luego Beto.
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
update public.items set status = 'bought', bought_by = auth.uid(), bought_at = now() - interval '5 minutes'
  where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
update public.items set status = 'bought', bought_by = auth.uid(), bought_at = now() - interval '1 minute'
  where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select is(
  (select status from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  'bought', 'E1 (Ana→Beto): queda comprado');
select is(
  (select bought_by from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'E1 (Ana→Beto): gana la primera en llegar (Ana)');
select ok(
  (select bought_at from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000001') < now() - interval '4 minutes',
  'E1 (Ana→Beto): se conserva la hora de la primera');

-- Orden inverso: Beto primero, luego Ana.
update public.items set status = 'bought', bought_by = auth.uid(), bought_at = now() - interval '1 minute'
  where id = 'aaaaaaaa-0000-0000-0000-000000000002';
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
update public.items set status = 'bought', bought_by = auth.uid(), bought_at = now() - interval '5 minutes'
  where id = 'aaaaaaaa-0000-0000-0000-000000000002';
select is(
  (select bought_by from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  '00000000-0000-0000-0000-0000000000b2'::uuid, 'E1 (Beto→Ana): gana Beto, que llegó primero');

-- Un segundo palomeo idéntico no da error.
select lives_ok(
  $$ update public.items set status = 'bought', bought_by = auth.uid(), bought_at = now()
     where id = 'aaaaaaaa-0000-0000-0000-000000000002' $$,
  'E1: un palomeo repetido no falla (idempotente)');

-- No se puede atribuir la compra a otra persona ni poner hora futura.
update public.items set status = 'bought', bought_by = '00000000-0000-0000-0000-0000000000b2',
  bought_at = now() + interval '1 day' where id = 'aaaaaaaa-0000-0000-0000-000000000007';
select is(
  (select bought_by from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000007'),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'E1: la compra se atribuye a quien hace la petición');
select ok(
  (select bought_at from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000007') <= now(),
  'E1: la hora de compra no puede estar en el futuro');

-- Despalomear y volver a palomear: la última acción en llegar manda sobre el estado.
update public.items set status = 'pending', bought_by = null, bought_at = null
  where id = 'aaaaaaaa-0000-0000-0000-000000000002';
select is(
  (select status from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  'pending', 'E1: despalomear devuelve el artículo a pendiente');
select is(
  (select bought_by from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  null, 'E1: despalomear limpia la atribución');

-- ============ Escenario 2: uno edita mientras otro borra ============
-- Borra Ana primero; la edición de Beto llega después.
update public.items set deleted_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000003';
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
update public.items set name = 'Huevo editado', quantity = 12 where id = 'aaaaaaaa-0000-0000-0000-000000000003';
select is(
  (select name from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000003'),
  'Huevo editado', 'E2 (borrar→editar): la edición tardía se guarda en la fila oculta');
select isnt(
  (select deleted_at from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000003'),
  null, 'E2 (borrar→editar): el artículo sigue borrado');

-- Edita Beto primero; el borrado de Ana llega después.
update public.items set name = 'Huevo B editado' where id = 'aaaaaaaa-0000-0000-0000-000000000004';
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
update public.items set deleted_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000004';
select isnt(
  (select deleted_at from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000004'),
  null, 'E2 (editar→borrar): el artículo queda borrado');
select is(
  (select name from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000004'),
  'Huevo B editado', 'E2 (editar→borrar): la edición previa se conserva en la fila');

-- Un cambio viejo no resucita un artículo borrado.
update public.items set deleted_at = null where id = 'aaaaaaaa-0000-0000-0000-000000000004';
select isnt(
  (select deleted_at from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000004'),
  null, 'E2: no se puede deshacer el borrado con un cambio posterior (solo restore_item)');

-- Palomear un artículo ya borrado tampoco lo cambia.
update public.items set status = 'bought', bought_by = auth.uid(), bought_at = now()
  where id = 'aaaaaaaa-0000-0000-0000-000000000004';
select isnt(
  (select deleted_at from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000004'),
  null, 'E2: palomear un artículo borrado no lo resucita');

-- ============ Escenario 3: dos editan la cantidad a la vez ============
-- Ana: 2 → 3 ; Beto: 2 → 5 (ambos partían de 2). Llega primero Ana.
update public.items set quantity = 3 where id = 'aaaaaaaa-0000-0000-0000-000000000005';
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
update public.items set quantity = 5 where id = 'aaaaaaaa-0000-0000-0000-000000000005';
select is(
  (select quantity from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000005'),
  5::numeric, 'E3 (Ana→Beto): gana el último en llegar (5), no se suman (no 8)');

-- Orden inverso.
update public.items set quantity = 5 where id = 'aaaaaaaa-0000-0000-0000-000000000006';
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
update public.items set quantity = 3 where id = 'aaaaaaaa-0000-0000-0000-000000000006';
select is(
  (select quantity from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000006'),
  3::numeric, 'E3 (Beto→Ana): gana el último en llegar (3)');

-- Campos distintos no se pisan: Ana cambia la nota, Beto la cantidad.
update public.items set note = 'sin azúcar' where id = 'aaaaaaaa-0000-0000-0000-000000000006';
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
update public.items set quantity = 4 where id = 'aaaaaaaa-0000-0000-0000-000000000006';
select is(
  (select note from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000006'),
  'sin azúcar', 'E3: editar la cantidad no borra la nota de otra persona');
select is(
  (select quantity from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000006'),
  4::numeric, 'E3: y la cantidad se actualiza');

-- ============ Listas: mismo criterio de borrado terminal ============
select tests.as_admin();
insert into public.lists (id, household_id, name)
values ('bbbbbbbb-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Depa');
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
update public.lists set deleted_at = now() where id = 'bbbbbbbb-0000-0000-0000-000000000001';
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
update public.lists set name = 'Depa nuevo' where id = 'bbbbbbbb-0000-0000-0000-000000000001';
select is(
  (select name from public.lists where id = 'bbbbbbbb-0000-0000-0000-000000000001'),
  'Depa', 'listas: renombrar una lista borrada no tiene efecto');
select isnt(
  (select deleted_at from public.lists where id = 'bbbbbbbb-0000-0000-0000-000000000001'),
  null, 'listas: sigue borrada');

select * from finish();
rollback;

-- Deshacer borrado (ADR 0003, caso 2).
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

select plan(19);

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
  ('aaaaaaaa-0000-0000-0000-000000000002'::uuid, 'Huevo')
) as t(i, n);

-- Ana borra la leche.
update public.items set deleted_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select is(
  (select deleted_by from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'el servidor anota quién borró');

-- Mientras está borrada, Beto la edita, la palomea y le suma.
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
update public.items set note = 'deslactosada' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
update public.items set status = 'bought', bought_by = auth.uid(), bought_at = now()
  where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select public.increment_item_quantity('aaaaaaaa-0000-0000-0000-000000000001', 1);
select isnt(
  (select deleted_at from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  null, 'los cambios de otra persona no resucitan el artículo');

-- Un UPDATE directo no puede deshacer el borrado; tampoco falsear quién borró.
update public.items set deleted_at = null where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select isnt(
  (select deleted_at from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  null, 'un PATCH con deleted_at = null no lo restaura');
select throws_ok(
  $$ update public.items set deleted_by = auth.uid()
     where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  '42501', null, 'el cliente no puede escribir deleted_by');

-- Beto no puede deshacer el borrado de Ana.
select is(
  public.restore_item('aaaaaaaa-0000-0000-0000-000000000001'),
  false, 'solo quien borró puede deshacer');
select isnt(
  (select deleted_at from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  null, 'sigue borrado');

-- Ana deshace: vuelve con los cambios de Beto.
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select is(
  public.restore_item('aaaaaaaa-0000-0000-0000-000000000001'), true, 'Ana deshace su borrado');
select results_eq(
  $$ select deleted_at, deleted_by, note, status, quantity, bought_by from public.items
     where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  $$ values (null::timestamptz, null::uuid, 'deslactosada'::text, 'bought'::text, 3::numeric(10,3),
     '00000000-0000-0000-0000-0000000000b2'::uuid) $$,
  'vuelve con la nota, el palomeo y la suma que hizo Beto mientras estaba borrado');
select is(
  public.restore_item('aaaaaaaa-0000-0000-0000-000000000001'),
  true, 'repetir (reintento) es inofensivo');

-- El permiso para restaurar no se queda activo en la transacción.
update public.items set deleted_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000001';
update public.items set deleted_at = null where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select isnt(
  (select deleted_at from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  null, 'después de restore_item un PATCH sigue sin poder restaurar');

-- Dos personas borran el mismo artículo: cuenta la primera en llegar.
update public.items set deleted_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000002';
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
update public.items set deleted_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000002';
select is(
  (select deleted_by from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'el segundo borrado no cambia quién borró');
select is(
  public.restore_item('aaaaaaaa-0000-0000-0000-000000000002'),
  false, 'quien borró en segundo lugar no puede deshacer el borrado de la primera');

-- Seguridad.
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select throws_ok(
  $$ select public.restore_item('aaaaaaaa-0000-0000-0000-000000000001') $$,
  '42501', null, 'una persona ajena no puede restaurar');
select throws_ok(
  $$ select public.restore_item('ffffffff-0000-0000-0000-000000000000') $$,
  '42501', null, 'artículo inexistente: mismo error');
select tests.as_anon();
select throws_ok(
  $$ select public.restore_item('aaaaaaaa-0000-0000-0000-000000000001') $$,
  '42501', null, 'sin sesión no se puede');

-- Al eliminarse la cuenta de quien borró, la referencia se limpia y el artículo sigue borrado.
select tests.as_admin();
update public.items set deleted_by = null where id = 'aaaaaaaa-0000-0000-0000-000000000002';
select is(
  (select deleted_by from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  null, 'la FK puede limpiar deleted_by');
select isnt(
  (select deleted_at from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  null, 'y el artículo sigue borrado');
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select is(
  public.restore_item('aaaaaaaa-0000-0000-0000-000000000002'),
  true, 'sin autor registrado, cualquier miembro puede restaurar');
select is(
  (select count(*) from public.items where deleted_at is null),
  1::bigint, 'queda visible solo el restaurado');

select * from finish();
rollback;

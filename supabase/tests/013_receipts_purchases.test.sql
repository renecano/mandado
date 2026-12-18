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

select plan(48);

insert into auth.users (id, email, instance_id, aud, role)
select u.id, u.email, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'
from (values
  ('00000000-0000-0000-0000-0000000000a1'::uuid, 'ana@example.com'),   -- dueña H1
  ('00000000-0000-0000-0000-0000000000b2'::uuid, 'beto@example.com'),  -- miembro H1
  ('00000000-0000-0000-0000-0000000000c3'::uuid, 'carla@example.com')  -- dueña H2
) as u(id, email);

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select public.create_household('Familia', 'Casa', '11111111-1111-1111-1111-111111111111');
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select public.create_household('Otra', 'Depa', '22222222-2222-2222-2222-222222222222');
select tests.as_admin();
insert into public.household_members (household_id, user_id, role) values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000b2', 'member');
create temp table lists_ref as select id, household_id from public.lists;
grant select on lists_ref to authenticated;

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.items (id, list_id, household_id, name, quantity) values
  ('aaaaaaaa-0000-0000-0000-000000000001', (select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'), '11111111-1111-1111-1111-111111111111', 'Leche entera', 2),
  ('aaaaaaaa-0000-0000-0000-000000000002', (select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'), '11111111-1111-1111-1111-111111111111', 'Huevo', 1);
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
insert into public.items (id, list_id, household_id, name) values
  ('aaaaaaaa-0000-0000-0000-0000000000f9', (select id from lists_ref where household_id = '22222222-2222-2222-2222-222222222222'), '22222222-2222-2222-2222-222222222222', 'Secreto');
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
insert into public.stores (id, household_id, name, kind, created_by)
values ('bbbbbbbb-0000-0000-0000-000000000009', '22222222-2222-2222-2222-222222222222', 'Tienda de Carla', 'tienda', '00000000-0000-0000-0000-0000000000c3');
select tests.as_admin();

-- ============================================================ item_key
select is(public.item_key('  Plátano  MACHO!! '), 'platano macho', 'item_key quita acentos, signos y espacios repetidos');
select is(public.item_key('Piña 1.5kg'), 'pina 1 5kg', 'item_key conserva letras y dígitos');
select is(public.item_key('ÁÉÍÓÚÜ'), 'aeiouu', 'item_key también normaliza mayúsculas acentuadas');
select is(public.item_key('***'), '', 'item_key de solo signos queda vacío');

-- ============================================================ compras manuales (trigger de items)
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
update public.items set status = 'bought' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select tests.as_admin();
select is((select count(*)::int from public.purchases where item_key = 'leche entera' and source = 'manual'), 1,
  'palomear un artículo deja una compra manual');
select is((select quantity from public.purchases where item_key = 'leche entera'), 2.000::numeric,
  'con la cantidad del artículo');
select is((select purchased_on from public.purchases where item_key = 'leche entera'),
  (now() at time zone 'America/Mexico_City')::date, 'fechada hoy (hora de Ciudad de México)');
select is((select created_by from public.purchases where item_key = 'leche entera'),
  '00000000-0000-0000-0000-0000000000b2'::uuid, 'a nombre de quien palomeó');

select tests.as_user('00000000-0000-0000-0000-0000000000b2');
update public.items set status = 'pending', bought_by = null, bought_at = null
where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select tests.as_admin();
select isnt((select deleted_at from public.purchases where item_key = 'leche entera'), null,
  'despalomear el mismo día retira la compra manual');
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
update public.items set status = 'bought' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select tests.as_admin();
select is((select count(*)::int from public.purchases where item_key = 'leche entera' and deleted_at is null), 1,
  'volver a palomear la reactiva, sin duplicar');

-- ============================================================ el cliente no escribe compras
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.purchases), 1, 'los miembros ven las compras del hogar');
select throws_ok($$ insert into public.purchases (household_id, item_key, item_name, purchased_on, source)
  values ('11111111-1111-1111-1111-111111111111', 'x', 'x', (now() at time zone 'America/Mexico_City')::date, 'manual') $$, '42501', null, 'el cliente no inserta compras');
select throws_ok($$ update public.purchases set item_name = 'otra' $$, '42501', null, 'ni las edita');
select throws_ok($$ delete from public.purchases $$, '42501', null, 'ni las borra');
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select is((select count(*)::int from public.purchases), 0, 'otro hogar no ve las compras');
select tests.as_anon();
select throws_ok($$ select * from public.purchases $$, '42501', null, 'anon no lee compras');

-- ============================================================ receipts
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select lives_ok($$ insert into public.receipts (id, household_id, store_id, purchased_on, total)
  values ('eeeeeeee-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', (select id from public.stores where slug = 'costco'), (now() at time zone 'America/Mexico_City')::date, 130.50) $$,
  'un miembro guarda un ticket');
select is((select created_by from public.receipts where id = 'eeeeeeee-0000-0000-0000-000000000001'), '00000000-0000-0000-0000-0000000000b2'::uuid, 'queda a su nombre');
select throws_ok($$ insert into public.receipts (household_id, purchased_on, created_by)
  values ('11111111-1111-1111-1111-111111111111', (now() at time zone 'America/Mexico_City')::date, '00000000-0000-0000-0000-0000000000a1') $$, '42501', null, 'no se puede guardar un ticket a nombre de otra persona');
select throws_ok($$ insert into public.receipts (household_id, purchased_on) values ('22222222-2222-2222-2222-222222222222', (now() at time zone 'America/Mexico_City')::date) $$,
  '42501', null, 'no se puede guardar un ticket en otro hogar');
select throws_ok($$ insert into public.receipts (household_id, purchased_on)
  values ('11111111-1111-1111-1111-111111111111', (now() at time zone 'America/Mexico_City')::date + 30) $$, '22008', null, 'la fecha del ticket no puede estar en el futuro');
select throws_ok($$ insert into public.receipts (household_id, purchased_on, store_id)
  values ('11111111-1111-1111-1111-111111111111', (now() at time zone 'America/Mexico_City')::date, 'bbbbbbbb-0000-0000-0000-000000000009') $$,
  '42501', null, 'no se puede usar la tienda propia de otro hogar');
select throws_ok($$ insert into public.receipts (household_id, purchased_on, total)
  values ('11111111-1111-1111-1111-111111111111', (now() at time zone 'America/Mexico_City')::date, -1) $$, '23514', null, 'el total no puede ser negativo');
select throws_ok($$ update public.receipts set total = 1 where id = 'eeeeeeee-0000-0000-0000-000000000001' $$, '42501', null,
  'el total de un ticket no se edita (sin permiso de columna)');

-- ============================================================ receipt_lines y compras del ticket
select lives_ok($$ insert into public.receipt_lines
  (id, receipt_id, household_id, position, raw_text, description, quantity, unit_price, line_total, matched_item_id)
  values ('eeeeeeee-1111-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 1, 'LECHE ENT 1L', 'Leche entera', 2, 24.50, 49.00, 'aaaaaaaa-0000-0000-0000-000000000001') $$,
  'un renglón del ticket, ligado a un artículo');
select is((select household_id from public.receipt_lines where id = 'eeeeeeee-1111-0000-0000-000000000001'),
  '11111111-1111-1111-1111-111111111111'::uuid, 'el hogar del renglón sale del ticket aunque el cliente mande otro');
select lives_ok($$ insert into public.receipt_lines (receipt_id, position, description, quantity, line_total)
  values ('eeeeeeee-0000-0000-0000-000000000001', 2, 'Bolsa', 1, 1.00) $$, 'un renglón sin artículo ligado');
select throws_ok($$ insert into public.receipt_lines (receipt_id, description, line_total, matched_item_id)
  values ('eeeeeeee-0000-0000-0000-000000000001', 'Secreto', 5, 'aaaaaaaa-0000-0000-0000-0000000000f9') $$, '42501', null, 'no se puede ligar un artículo de otro hogar');
select throws_ok($$ insert into public.receipt_lines (receipt_id, description, quantity, line_total)
  values ('eeeeeeee-0000-0000-0000-000000000001', 'Cero', 0, 5) $$, '23514', null, 'la cantidad debe ser mayor que cero');
select throws_ok($$ insert into public.receipt_lines (receipt_id, description, line_total)
  values ('eeeeeeee-0000-0000-0000-000000000001', '   ', 5) $$, '23514', null, 'la descripción no puede quedar vacía');
select throws_ok($$ update public.receipt_lines set line_total = 1 $$, '42501', null, 'los renglones no se editan');
select throws_ok($$ delete from public.receipt_lines $$, '42501', null, 'ni se borran');

select tests.as_admin();
select is((select source from public.purchases where item_key = 'leche entera'), 'receipt',
  'la compra del ticket reemplaza a la manual del mismo día');
select is((select unit_price from public.purchases where item_key = 'leche entera'), 24.50::numeric, 'con el precio unitario');
select is((select store_id from public.purchases where item_key = 'leche entera'),
  (select id from public.stores where slug = 'costco'), 'y la tienda');
select is((select quantity from public.purchases where item_key = 'leche entera'), 2.000::numeric,
  'la cantidad del renglón reemplaza a la manual');
select is((select count(*)::int from public.purchases where item_key = 'bolsa' and receipt_id = 'eeeeeeee-0000-0000-0000-000000000001'), 1,
  'los renglones sin artículo también quedan en el historial por su descripción');

-- Dos renglones del mismo producto en un ticket se suman.
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
insert into public.receipts (id, household_id, purchased_on) values ('eeeeeeee-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', (now() at time zone 'America/Mexico_City')::date - 3);
insert into public.receipt_lines (receipt_id, description, quantity, line_total) values
  ('eeeeeeee-0000-0000-0000-000000000002', 'Yogurt fresa', 1, 12.00), ('eeeeeeee-0000-0000-0000-000000000002', 'YOGURT FRESA', 2, 24.00);
select tests.as_admin();
select is((select quantity from public.purchases where item_key = 'yogurt fresa'), 3.000::numeric,
  'dos renglones iguales del mismo ticket suman cantidades');
select is((select unit_price from public.purchases where item_key = 'yogurt fresa'), 12.00::numeric,
  'sin precio unitario se calcula del total entre la cantidad');

-- Aislamiento
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select is((select count(*)::int from public.receipts), 0, 'otro hogar no ve los tickets');
select is((select count(*)::int from public.receipt_lines), 0, 'ni sus renglones');
select throws_ok($$ insert into public.receipt_lines (receipt_id, description, line_total)
  values ('eeeeeeee-0000-0000-0000-000000000001', 'Intruso', 1) $$, '42501', null, 'otro hogar no agrega renglones a un ticket ajeno');
select tests.as_anon();
select throws_ok($$ select * from public.receipts $$, '42501', null, 'anon no lee tickets');

-- Historial de actividad
select tests.as_admin();
select is((select count(*)::int from public.activity_log
           where kind = 'receipt_added' and store_name = 'Costco'
             and actor_id = '00000000-0000-0000-0000-0000000000b2'), 1, 'guardar un ticket queda en el historial con la tienda y quién');

-- Borrar un ticket
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select is(tests.affected($q$ update public.receipts set deleted_at = now() where id = 'eeeeeeee-0000-0000-0000-000000000002' $q$), 1,
  'cualquier miembro puede borrar un ticket');
select lives_ok($$ update public.receipts set deleted_at = null where id = 'eeeeeeee-0000-0000-0000-000000000002' $$,
  'intentar deshacer el borrado no falla…');
select isnt((select deleted_at from public.receipts where id = 'eeeeeeee-0000-0000-0000-000000000002'), null, '…pero el ticket borrado no vuelve');
select tests.as_admin();
select is((select count(*)::int from public.purchases where receipt_id = 'eeeeeeee-0000-0000-0000-000000000002' and deleted_at is null), 0,
  'borrar el ticket retira las compras que generó');

select * from finish();
rollback;

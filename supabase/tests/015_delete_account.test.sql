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

select plan(35);

insert into auth.users (id, email, instance_id, aud, role)
select u.id, u.email, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'
from (values
  ('00000000-0000-0000-0000-0000000000a1'::uuid, 'ana@example.com'),   -- dueña de H1 (compartido con Beto) y única persona de H3
  ('00000000-0000-0000-0000-0000000000b2'::uuid, 'beto@example.com'),  -- miembro de H1
  ('00000000-0000-0000-0000-0000000000c3'::uuid, 'carla@example.com')  -- dueña de H2 (otro hogar)
) as u(id, email);

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select public.create_household('Familia', 'Casa', '11111111-1111-1111-1111-111111111111');
select public.create_household('Mi hogar solo', 'Mi lista', '33333333-3333-3333-3333-333333333333');
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select public.create_household('Otra', 'Depa', '22222222-2222-2222-2222-222222222222');
select tests.as_admin();
insert into public.household_members (household_id, user_id, role) values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000b2', 'member');
create temp table lists_ref as select id, household_id from public.lists;
grant select on lists_ref to authenticated;

-- Contenido de Ana en el hogar compartido y en el suyo
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.items (id, list_id, household_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', (select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'), '11111111-1111-1111-1111-111111111111', 'Leche'),
  ('aaaaaaaa-0000-0000-0000-000000000002', (select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'), '11111111-1111-1111-1111-111111111111', 'Huevo'),
  ('aaaaaaaa-0000-0000-0000-000000000003', (select id from lists_ref where household_id = '33333333-3333-3333-3333-333333333333'), '33333333-3333-3333-3333-333333333333', 'Solo mío');
update public.items set status = 'bought', bought_by = '00000000-0000-0000-0000-0000000000a1', bought_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000001';
update public.items set deleted_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000002';
insert into public.item_comments (item_id, household_id, body) values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Comentario de Ana');
insert into public.receipts (id, household_id, purchased_on, total)
values ('eeeeeeee-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', (now() at time zone 'America/Mexico_City')::date, 50);
insert into public.receipt_lines (receipt_id, description, line_total, matched_item_id)
values ('eeeeeeee-0000-0000-0000-000000000001', 'Leche', 50, 'aaaaaaaa-0000-0000-0000-000000000001');
insert into public.item_stores (item_id, store_id, household_id, price, price_date)
values ('aaaaaaaa-0000-0000-0000-000000000001', (select id from public.stores where slug = 'costco'), '11111111-1111-1111-1111-111111111111', 25, (now() at time zone 'America/Mexico_City')::date);
insert into public.restock_dismissals (household_id, item_name) values ('11111111-1111-1111-1111-111111111111', 'Pan');
insert into public.notification_prefs (id, comments) values ('00000000-0000-0000-0000-0000000000a1', false);
select tests.as_admin();
insert into public.push_tokens (token, user_id) values ('ExponentPushToken[ana]', '00000000-0000-0000-0000-0000000000a1');
insert into public.invitations (household_id, code, created_by, expires_at)
values ('11111111-1111-1111-1111-111111111111', 'ABC234', '00000000-0000-0000-0000-0000000000a1', now() + interval '7 days');
-- Beto también comenta, para comprobar que lo suyo no se toca
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
insert into public.item_comments (item_id, household_id, body) values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Comentario de Beto');
select tests.as_admin();

-- ============================================================ antes de borrar
select tests.as_anon();
select throws_ok($$ select public.delete_my_account() $$, '42501', null, 'sin sesión no se puede borrar una cuenta');
select tests.as_admin();

-- ============================================================ Ana borra su cuenta
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$ select public.delete_my_account() $$, 'una persona borra su cuenta');
select tests.as_admin();

select is((select count(*)::int from auth.users where id = '00000000-0000-0000-0000-0000000000a1'), 0, 'la cuenta ya no existe');
select is((select count(*)::int from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'), 0, 'ni su perfil');
select is((select count(*)::int from public.household_members where user_id = '00000000-0000-0000-0000-0000000000a1'), 0, 'ni su pertenencia a hogares');
select is((select count(*)::int from public.push_tokens where user_id = '00000000-0000-0000-0000-0000000000a1'), 0, 'ni sus tokens de aviso');
select is((select count(*)::int from public.notification_prefs where id = '00000000-0000-0000-0000-0000000000a1'), 0, 'ni sus preferencias');
select is((select count(*)::int from public.restock_dismissals where dismissed_by = '00000000-0000-0000-0000-0000000000a1'), 0, 'ni sus descartes de sugerencias');

-- Hogar donde era la única persona: se va completo
select is((select count(*)::int from public.households where id = '33333333-3333-3333-3333-333333333333'), 0, 'su hogar de una sola persona se borra');
select is((select count(*)::int from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000003'), 0, 'con sus artículos');

-- Hogar compartido: se queda para Beto, sin el nombre de Ana
select is((select count(*)::int from public.households where id = '11111111-1111-1111-1111-111111111111'), 1, 'el hogar compartido sigue existiendo');
select is((select role from public.household_members where household_id = '11111111-1111-1111-1111-111111111111' and user_id = '00000000-0000-0000-0000-0000000000b2'), 'owner',
  'Beto, la persona que llevaba más tiempo, pasa a owner');
select is((select added_by from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000001'), null, 'lo que Ana agregó se queda, sin autor');
select is((select status from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'bought', 'un artículo que compró sigue comprado');
select is((select bought_by from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000001'), null, '…sin nombre');
select isnt((select deleted_at from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000002'), null, 'un artículo que ya estaba borrado sigue borrado');
select is((select added_by from public.items where id = 'aaaaaaaa-0000-0000-0000-000000000002'), null, '…también sin autor');
select is((select author_id from public.item_comments where body = 'Comentario de Ana'), null, 'su comentario queda sin autor');
select is((select author_id from public.item_comments where body = 'Comentario de Beto'), '00000000-0000-0000-0000-0000000000b2'::uuid,
  'el comentario de Beto no se toca');
select is((select created_by from public.receipts where id = 'eeeeeeee-0000-0000-0000-000000000001'), null,
  'el ticket que registró se queda, sin autor');
select is((select count(*)::int from public.receipt_lines where receipt_id = 'eeeeeeee-0000-0000-0000-000000000001'), 1,
  'con sus renglones');
select is((select price_by from public.item_stores where item_id = 'aaaaaaaa-0000-0000-0000-000000000001'), null, 'un precio que puso se queda, sin autor');
select is((select created_by from public.invitations where code = 'ABC234'), null, 'una invitación que creó se queda, sin autor');
select is((select count(*)::int from public.purchases where household_id = '11111111-1111-1111-1111-111111111111' and deleted_at is null), 1,
  'el historial de compras del hogar se conserva');

-- Otro hogar no se entera
select is((select count(*)::int from public.households where id = '22222222-2222-2222-2222-222222222222'), 1, 'otro hogar sigue intacto');
select is((select count(*)::int from public.household_members where household_id = '22222222-2222-2222-2222-222222222222'), 1, 'con su dueña');

-- Beto sigue pudiendo usar el hogar y ve los nombres que quedan
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select is((select count(*)::int from public.items where household_id = '11111111-1111-1111-1111-111111111111'), 2, 'Beto sigue viendo los artículos');
select lives_ok($$ update public.items set status = 'pending', bought_by = null, bought_at = null
  where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$, 'y puede despalomear lo que compró Ana');
select lives_ok($$ insert into public.items (list_id, household_id, name)
  values ((select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'), '11111111-1111-1111-1111-111111111111', 'Nuevo') $$, 'y agregar artículos');

-- Quien borra su cuenta con otro owner presente no promueve a nadie de más
select tests.as_admin();
insert into public.household_members (household_id, user_id, role) values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000c3', 'owner');
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select lives_ok($$ select public.delete_my_account() $$, 'Carla borra su cuenta');
select tests.as_admin();
select is((select count(*)::int from public.households where id = '22222222-2222-2222-2222-222222222222'), 0, 'su hogar único se borra');
select is((select role from public.household_members where household_id = '11111111-1111-1111-1111-111111111111' and user_id = '00000000-0000-0000-0000-0000000000b2'), 'owner',
  'Beto sigue siendo owner del hogar compartido');
select is((select count(*)::int from public.household_members where household_id = '11111111-1111-1111-1111-111111111111'), 1, 'y Carla ya no es miembro');

-- La bandera de borrado no la puede fijar un cliente: sigue protegido el autor de los comentarios
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select throws_ok($$ update public.item_comments set author_id = '00000000-0000-0000-0000-0000000000b2' where body = 'Comentario de Ana' $$,
  '42501', null, 'un cliente sigue sin poder cambiar el autor de un comentario');
select is((select public.is_erasing()), false, 'fuera del borrado de cuenta la bandera está apagada');

select * from finish();
rollback;

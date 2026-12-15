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

select plan(46);

insert into auth.users (id, email, instance_id, aud, role)
select u.id, u.email, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'
from (values
  ('00000000-0000-0000-0000-0000000000a1'::uuid, 'ana@example.com'),   -- owner H1 (autora)
  ('00000000-0000-0000-0000-0000000000b2'::uuid, 'beto@example.com'),  -- miembro H1
  ('00000000-0000-0000-0000-0000000000c3'::uuid, 'carla@example.com'), -- dueña H2
  ('00000000-0000-0000-0000-0000000000d4'::uuid, 'dani@example.com')   -- miembro H1 con avisos de artículos apagados
) as u(id, email);

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select public.create_household('Familia', 'Casa', '11111111-1111-1111-1111-111111111111');
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select public.create_household('Otra', 'Depa', '22222222-2222-2222-2222-222222222222');
select tests.as_admin();
insert into public.household_members (household_id, user_id, role) values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000b2', 'member'),
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000d4', 'member');
create temp table lists_ref as select id, household_id from public.lists;
grant select on lists_ref to authenticated;

-- ============================================================ tokens (solo por RPC)
select tests.as_anon();
select throws_ok($$ select public.register_push_token('ExponentPushToken[anon]') $$,
  '42501', null, 'anon no registra tokens');

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$ select public.register_push_token('ExponentPushToken[aaa]') $$,
  'una persona registra el token de su teléfono');
select throws_ok($$ select public.register_push_token('token-cualquiera') $$,
  '23514', null, 'un token con formato inválido se rechaza');
select throws_ok($$ select * from public.push_tokens $$,
  '42501', null, 'los tokens no se leen desde el cliente');
select throws_ok($$ insert into public.push_tokens (token, user_id)
  values ('ExponentPushToken[x]', '00000000-0000-0000-0000-0000000000a1') $$,
  '42501', null, 'los tokens no se escriben directo');

select public.register_push_token('ExponentPushToken[shared]');
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select public.register_push_token('ExponentPushToken[shared]');
select tests.as_admin();
select is((select user_id from public.push_tokens where token = 'ExponentPushToken[shared]'),
  '00000000-0000-0000-0000-0000000000b2'::uuid, 'si otra cuenta entra al mismo teléfono, el token pasa a ella');
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select public.unregister_push_token('ExponentPushToken[shared]');
select tests.as_admin();
select is((select count(*)::int from public.push_tokens where token = 'ExponentPushToken[shared]'),
  1, 'nadie quita el token de otra cuenta');
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select public.unregister_push_token('ExponentPushToken[shared]');
select tests.as_admin();
select is((select count(*)::int from public.push_tokens where token = 'ExponentPushToken[shared]'),
  0, 'al cerrar sesión el token se quita');

select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select public.register_push_token('ExponentPushToken[bbb]');
select tests.as_user('00000000-0000-0000-0000-0000000000d4');
select public.register_push_token('ExponentPushToken[ddd]');
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select public.register_push_token('ExponentPushToken[ccc]');

-- ============================================================ preferencias
select tests.as_user('00000000-0000-0000-0000-0000000000d4');
select lives_ok($$ insert into public.notification_prefs (id, items_added) values ('00000000-0000-0000-0000-0000000000d4', false) $$,
  'cada persona guarda sus preferencias');
select throws_ok($$ insert into public.notification_prefs (id) values ('00000000-0000-0000-0000-0000000000a1') $$,
  '42501', null, 'no se escriben las preferencias de otra persona');
select throws_ok($$ update public.notification_prefs set id = '00000000-0000-0000-0000-0000000000a1' where id = '00000000-0000-0000-0000-0000000000d4' $$,
  '42501', null, 'el id de las preferencias no cambia');
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select is((select count(*)::int from public.notification_prefs), 0,
  'nadie ve las preferencias de otra persona');
select is(tests.affected($q$ update public.notification_prefs set items_added = true
  where id = '00000000-0000-0000-0000-0000000000d4' $q$), 0, 'nadie edita las preferencias de otra persona');
select tests.as_anon();
select throws_ok($$ select * from public.notification_prefs $$, '42501', null,
  'anon no lee preferencias');

-- ============================================================ la bandeja es solo del servidor
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$ select * from public.notification_outbox $$, '42501', null,
  'el cliente no lee la bandeja');
select throws_ok($$ insert into public.notification_outbox (kind, group_key, household_id, actor_id)
  values ('items_added', 'x', '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000a1') $$, '42501', null,
  'el cliente no puede fabricar avisos');
select throws_ok($$ select * from public.claim_notifications() $$, '42501', null,
  'el cliente no puede repartir avisos');
select throws_ok($$ select public.dispatch_notifications() $$, '42501', null,
  'el cliente no puede despertar el envío');

-- ============================================================ agrupamiento y reparto
-- Ana agrega 3 artículos; en H2 Carla (sola en su hogar) agrega uno.
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.items (id, list_id, household_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001',
   (select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'), '11111111-1111-1111-1111-111111111111', 'Leche'),
  ('aaaaaaaa-0000-0000-0000-000000000002',
   (select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'), '11111111-1111-1111-1111-111111111111', 'Huevo'),
  ('aaaaaaaa-0000-0000-0000-000000000003',
   (select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'), '11111111-1111-1111-1111-111111111111', 'Pan');
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
insert into public.items (list_id, household_id, name)
values ((select id from lists_ref where household_id = '22222222-2222-2222-2222-222222222222'), '22222222-2222-2222-2222-222222222222', 'Tortillas');
select tests.as_admin();
select is((select count(*)::int from public.notification_outbox
           where household_id = '11111111-1111-1111-1111-111111111111' and kind = 'items_added'), 3,
  'cada alta deja un evento en la bandeja');
select is((select count(distinct group_key)::int from public.notification_outbox
           where household_id = '11111111-1111-1111-1111-111111111111'), 1, 'los tres eventos son del mismo grupo (hogar y autora)');
select is((select count(*)::int from public.notification_outbox where household_id = '22222222-2222-2222-2222-222222222222'), 0,
  'en un hogar de una sola persona no hay a quién avisar, así que no se encola');

set local role service_role;
select is((select count(*)::int from public.claim_notifications()), 0,
  'dentro de la ventana de 60 s todavía no se manda nada');
reset role;

update public.notification_outbox set created_at = now() - interval '2 minutes';
set local role service_role;
create temp table claim1 as select * from public.claim_notifications();
reset role;
select is((select count(*)::int from claim1), 1,
  'pasada la ventana sale un solo aviso, para el único destinatario con avisos activos');
select is((select recipient_id from claim1), '00000000-0000-0000-0000-0000000000b2'::uuid,
  'el destinatario es Beto: Ana es la autora, Dani los apagó y Carla es de otro hogar');
select is((select item_count from claim1), 3, 'el aviso agrupa los 3 artículos');
select is((select token from claim1), 'ExponentPushToken[bbb]', 'va al token de Beto');
select is((select actor_name from claim1) is not null, true, 'incluye el nombre de la autora');
select is((select count(*)::int from public.notification_outbox where claimed_at is null), 0,
  'los eventos quedan reclamados');
set local role service_role;
select is((select count(*)::int from public.claim_notifications()), 0,
  'un aviso ya reclamado no se manda otra vez');
reset role;

-- Espera máxima: una autora que sigue agregando no retrasa el aviso para siempre.
delete from public.notification_outbox;
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.items (id, list_id, household_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000004',
   (select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'), '11111111-1111-1111-1111-111111111111', 'Arroz'),
  ('aaaaaaaa-0000-0000-0000-000000000005',
   (select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'), '11111111-1111-1111-1111-111111111111', 'Frijol');
select tests.as_admin();
update public.notification_outbox set created_at = now() - interval '6 minutes'
where item_id = 'aaaaaaaa-0000-0000-0000-000000000004';
set local role service_role;
create temp table claim2 as select * from public.claim_notifications();
reset role;
select is((select item_count from claim2), 2,
  'tras 5 min de espera se manda aunque el último artículo sea de hace segundos');

-- Un artículo borrado antes de mandarse no se anuncia.
delete from public.notification_outbox;
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.items (id, list_id, household_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000006',
   (select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'), '11111111-1111-1111-1111-111111111111', 'Atún');
update public.items set deleted_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000006';
select tests.as_admin();
update public.notification_outbox set created_at = now() - interval '2 minutes';
set local role service_role;
select is((select count(*)::int from public.claim_notifications()), 0,
  'si el artículo se borró antes de mandarse, no hay aviso');
reset role;

-- Preferencias: Beto apaga los avisos de artículos.
delete from public.notification_outbox;
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
insert into public.notification_prefs (id, items_added) values ('00000000-0000-0000-0000-0000000000b2', false);
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.items (list_id, household_id, name)
values ((select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'), '11111111-1111-1111-1111-111111111111', 'Jabón');
select tests.as_admin();
update public.notification_outbox set created_at = now() - interval '2 minutes';
set local role service_role;
select is((select count(*)::int from public.claim_notifications()), 0,
  'con los avisos de artículos apagados nadie en el hogar los recibe');
reset role;

-- ============================================================ "X va a [tienda]"
delete from public.notification_outbox;
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.item_stores (item_id, store_id)
values ('aaaaaaaa-0000-0000-0000-000000000001', (select id from public.stores where slug = 'costco'));
insert into public.store_trips (household_id, store_id)
values ('11111111-1111-1111-1111-111111111111', (select id from public.stores where slug = 'costco'));
select tests.as_admin();
select is((select count(*)::int from public.notification_outbox where kind = 'store_trip'), 1,
  'avisar que se va a una tienda deja un evento');
set local role service_role;
create temp table claim3 as select * from public.claim_notifications();
reset role;
select is((select count(*)::int from claim3), 2,
  'se manda de inmediato, a Beto y a Dani (sus avisos de tiendas siguen activos), no a Ana');
select is((select store_name from claim3 limit 1), 'Costco', 'el aviso lleva el nombre de la tienda');
select is((select store_pending from claim3 limit 1), 1,
  'y cuántos pendientes del hogar se consiguen ahí');
select is((select count(*)::int from claim3 where recipient_id = '00000000-0000-0000-0000-0000000000a1'), 0,
  'nunca se avisa a quien hizo el cambio');

-- Un segundo aviso de la misma persona y tienda en menos de 10 minutos no se repite.
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.store_trips (household_id, store_id)
values ('11111111-1111-1111-1111-111111111111', (select id from public.stores where slug = 'costco'));
select tests.as_admin();
select is((select count(*)::int from public.notification_outbox where kind = 'store_trip'), 1,
  'avisar dos veces seguidas de la misma tienda no manda dos avisos');

-- Dani deja el hogar: ya no recibe nada. Beto (con avisos de tiendas activos) sí.
delete from public.household_members where household_id = '11111111-1111-1111-1111-111111111111' and user_id = '00000000-0000-0000-0000-0000000000d4';
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.store_trips (household_id, store_id)
values ('11111111-1111-1111-1111-111111111111', (select id from public.stores where slug = 'oxxo'));
select tests.as_admin();
set local role service_role;
create temp table claim4 as select * from public.claim_notifications();
reset role;
select is((select array_agg(recipient_id) from claim4), array['00000000-0000-0000-0000-0000000000b2'::uuid],
  'quien ya no es miembro no recibe avisos del hogar');

-- Preferencia de tiendas apagada.
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
update public.notification_prefs set store_trips = false where id = '00000000-0000-0000-0000-0000000000b2';
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.store_trips (household_id, store_id)
values ('11111111-1111-1111-1111-111111111111', (select id from public.stores where slug = 'sams-club'));
select tests.as_admin();
set local role service_role;
select is((select count(*)::int from public.claim_notifications()), 0,
  'con los avisos de tiendas apagados no llega nada');
reset role;

-- ============================================================ reintentos y limpieza
insert into public.notification_outbox (kind, group_key, household_id, actor_id, store_id)
values ('store_trip', 'trip:retry', '11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000a1', (select id from public.stores where slug = 'oxxo'));
update public.notification_prefs set store_trips = true where id = '00000000-0000-0000-0000-0000000000b2';
set local role service_role;
create temp table claim5 as select * from public.claim_notifications();
select public.release_notifications((select event_ids from claim5 limit 1));
reset role;
select is((select count(*)::int from public.notification_outbox
           where group_key = 'trip:retry' and claimed_at is null), 1,
  'si el envío falla, el evento vuelve a la cola');
select is((select attempts from public.notification_outbox where group_key = 'trip:retry'), 1,
  'y se cuenta el intento');
update public.notification_outbox set attempts = 5 where group_key = 'trip:retry';
set local role service_role;
select is((select count(*)::int from public.claim_notifications()), 0,
  'tras 5 intentos fallidos se deja de intentar');
select public.remove_push_tokens(array['ExponentPushToken[bbb]']);
reset role;
select is((select count(*)::int from public.push_tokens where token = 'ExponentPushToken[bbb]'), 0,
  'un token que Expo marca como inexistente se elimina');

-- ============================================================ despertador
insert into public.notification_outbox (kind, group_key, household_id, actor_id, store_id)
values ('store_trip', 'trip:wake', '11111111-1111-1111-1111-111111111111',
        '00000000-0000-0000-0000-0000000000a1', (select id from public.stores where slug = 'oxxo'));
select lives_ok($$ select public.dispatch_notifications() $$,
  'sin URL ni llave en Vault, el despertador no hace nada ni falla');
select is((select count(*)::int from cron.job where jobname in ('mandado-dispatch-notifications', 'mandado-purge-notifications')), 2,
  'están programados el despertador (cada 30 s) y la limpieza diaria');

select * from finish();
rollback;

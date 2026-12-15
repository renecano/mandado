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

select plan(42);

insert into auth.users (id, email, instance_id, aud, role)
select u.id, u.email, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'
from (values
  ('00000000-0000-0000-0000-0000000000a1'::uuid, 'ana@example.com'),   -- owner H1, agrega los artículos
  ('00000000-0000-0000-0000-0000000000b2'::uuid, 'beto@example.com'),  -- miembro H1
  ('00000000-0000-0000-0000-0000000000c3'::uuid, 'carla@example.com'), -- dueña H2
  ('00000000-0000-0000-0000-0000000000d4'::uuid, 'dani@example.com')   -- miembro H1
) as u(id, email);

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select public.create_household('Familia', 'Casa', '11111111-1111-1111-1111-111111111111');
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select public.create_household('Otra', 'Depa', '22222222-2222-2222-2222-222222222222');
select tests.as_admin();
insert into public.household_members (household_id, user_id, role) values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000b2', 'member'), ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000d4', 'member');
create temp table lists_ref as select id, household_id from public.lists;
grant select on lists_ref to authenticated;
insert into public.push_tokens (token, user_id) values
  ('ExponentPushToken[aaa]', '00000000-0000-0000-0000-0000000000a1'), ('ExponentPushToken[bbb]', '00000000-0000-0000-0000-0000000000b2'),
  ('ExponentPushToken[ccc]', '00000000-0000-0000-0000-0000000000c3'), ('ExponentPushToken[ddd]', '00000000-0000-0000-0000-0000000000d4');

-- ============================================================ artículos de partida
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.items (id, list_id, household_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', (select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'), '11111111-1111-1111-1111-111111111111', 'Leche'),
  ('aaaaaaaa-0000-0000-0000-000000000002', (select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'), '11111111-1111-1111-1111-111111111111', 'Huevo'),
  ('aaaaaaaa-0000-0000-0000-000000000003', (select id from lists_ref where household_id = '11111111-1111-1111-1111-111111111111'), '11111111-1111-1111-1111-111111111111', 'Pan');
select tests.as_admin();
delete from public.notification_outbox;

-- ============================================================ comentarios
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select lives_ok(
  $$ insert into public.item_comments (id, item_id, household_id, body)
     values ('c0c0c0c0-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Compra la de 6, ¿sí?') $$,
  'un miembro comenta en un artículo');
select is((select author_id from public.item_comments where id = 'c0c0c0c0-0000-0000-0000-000000000001'),
  '00000000-0000-0000-0000-0000000000b2'::uuid, 'la autoría queda con quien comenta');
select is((select household_id from public.item_comments where id = 'c0c0c0c0-0000-0000-0000-000000000001'),
  '11111111-1111-1111-1111-111111111111'::uuid, 'el hogar sale del artículo aunque el cliente mande otro');
select throws_ok(
  $$ insert into public.item_comments (item_id, household_id, body, author_id)
     values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Soy Ana', '00000000-0000-0000-0000-0000000000a1') $$,
  '42501', null, 'no se puede comentar en nombre de otra persona');
select throws_ok(
  $$ insert into public.item_comments (item_id, household_id, body)
     values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '   ') $$,
  '23514', null, 'un comentario vacío se rechaza');
select throws_ok(
  $$ insert into public.item_comments (item_id, household_id, body)
     values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', repeat('x', 1001)) $$,
  '23514', null, 'un comentario de más de 1000 caracteres se rechaza');
select throws_ok(
  $$ update public.item_comments set body = 'editado'
     where id = 'c0c0c0c0-0000-0000-0000-000000000001' $$,
  '42501', null, 'el texto de un comentario no se edita (sin permiso de columna)');
select throws_ok(
  $$ delete from public.item_comments where id = 'c0c0c0c0-0000-0000-0000-000000000001' $$,
  '42501', null, 'no hay borrado físico');

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.item_comments), 1, 'el resto del hogar ve el comentario');
select is(tests.affected($q$ update public.item_comments set deleted_at = now()
  where id = 'c0c0c0c0-0000-0000-0000-000000000001' $q$), 0,
  'otra persona del hogar no puede borrar un comentario ajeno');

select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select is((select count(*)::int from public.item_comments), 0, 'otro hogar no ve los comentarios');
select throws_ok(
  $$ insert into public.item_comments (item_id, household_id, body)
     values ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Intruso') $$,
  '42501', null, 'otro hogar no comenta en artículos ajenos');

select tests.as_anon();
select throws_ok($$ select * from public.item_comments $$, '42501', null, 'anon no lee comentarios');

select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select lives_ok(
  $$ insert into public.item_comments (id, item_id, household_id, body)
     values ('c0c0c0c0-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Este lo borro') $$,
  'otro comentario, para borrarlo');
select lives_ok(
  $$ update public.item_comments set deleted_at = now()
     where id = 'c0c0c0c0-0000-0000-0000-000000000002' $$,
  'quien comentó puede borrar su comentario');
select lives_ok(
  $$ update public.item_comments set deleted_at = null
     where id = 'c0c0c0c0-0000-0000-0000-000000000002' $$,
  'intentar deshacer el borrado no falla…');
select isnt(
  (select deleted_at from public.item_comments where id = 'c0c0c0c0-0000-0000-0000-000000000002'),
  null, '…pero un comentario borrado no vuelve');

-- ============================================================ historial (solo lo escriben triggers)
select tests.as_admin();
select is((select count(*)::int from public.activity_log where kind = 'item_added'), 3,
  'cada alta de artículo deja su renglón de historial');
select is((select actor_id from public.activity_log where kind = 'item_added' limit 1),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'la autoría sale de quien hizo la petición');
select is((select count(*)::int from public.activity_log
           where kind = 'comment_added' and item_name = 'Leche'
             and actor_id = '00000000-0000-0000-0000-0000000000b2'), 1,
  'comentar queda en el historial con el nombre del artículo y quién comentó');

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$ insert into public.activity_log (household_id, kind)
  values ('11111111-1111-1111-1111-111111111111', 'item_added') $$, '42501', null, 'el cliente no puede escribir historial');
select throws_ok($$ update public.activity_log set actor_id = '00000000-0000-0000-0000-0000000000a1' $$,
  '42501', null, 'el cliente no puede reescribir historial');
select throws_ok($$ delete from public.activity_log $$, '42501', null,
  'el cliente no puede borrar historial');
select ok((select count(*) from public.activity_log) >= 4, 'los miembros ven el historial del hogar');

select tests.as_user('00000000-0000-0000-0000-0000000000b2');
update public.items set status = 'bought' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select tests.as_user('00000000-0000-0000-0000-0000000000d4');
update public.items set deleted_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000002';
select tests.as_admin();
select is((select actor_id from public.activity_log where kind = 'item_bought'),
  '00000000-0000-0000-0000-0000000000b2'::uuid, 'quien palomea queda como autor de la compra');
select is((select actor_id from public.activity_log where kind = 'item_deleted'),
  '00000000-0000-0000-0000-0000000000d4'::uuid, 'quien borra queda como autor del borrado');

select tests.as_user('00000000-0000-0000-0000-0000000000d4');
select is((select public.restore_item('aaaaaaaa-0000-0000-0000-000000000002')), true, 'se puede deshacer el borrado propio');
select tests.as_admin();
select is((select count(*)::int from public.activity_log where kind = 'item_restored'), 1,
  'deshacer queda en el historial');

-- Limpiar lo ya comprado no ensucia el historial con "borró".
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
update public.items set deleted_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select tests.as_admin();
select is((select count(*)::int from public.activity_log
           where kind = 'item_deleted' and item_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 0,
  'borrar un artículo ya comprado no se anota como borrado');

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.store_trips (household_id, store_id)
values ('11111111-1111-1111-1111-111111111111', (select id from public.stores where slug = 'costco'));
select tests.as_admin();
select is((select store_name from public.activity_log where kind = 'store_trip'), 'Costco',
  'avisar que se va a una tienda queda en el historial');

select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select is((select count(*)::int from public.activity_log), 0, 'otro hogar no ve este historial');
select tests.as_anon();
select throws_ok($$ select * from public.activity_log $$, '42501', null, 'anon no lee historial');

select tests.as_admin();
update public.activity_log set created_at = now() - interval '100 days' where kind = 'item_added';
set local role service_role;
select public.purge_activity();
reset role;
select is((select count(*)::int from public.activity_log where kind = 'item_added'), 0,
  'el historial de más de 90 días se purga');

-- ============================================================ avisos de comentarios
delete from public.notification_outbox;
delete from public.item_comments;
-- Beto comenta en el artículo de Ana: el hilo lo forman Ana (agregó el artículo) y Beto.
select tests.as_user('00000000-0000-0000-0000-0000000000b2');
insert into public.item_comments (item_id, household_id, body) values ('aaaaaaaa-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'Pan integral');
select tests.as_admin();
update public.notification_outbox set created_at = now() - interval '1 minute';
set local role service_role;
create temp table cc1 as select * from public.claim_notifications();
reset role;
select is((select array_agg(recipient_id) from cc1), array['00000000-0000-0000-0000-0000000000a1'::uuid],
  'el primer comentario avisa solo a quien agregó el artículo (Dani no participa)');
select is((select kind from cc1), 'comment', 'el aviso es de tipo comentario');
select is((select item_name from cc1), 'Pan', 'lleva el nombre del artículo');
select is((select comment_preview from cc1), 'Pan integral', 'y el comienzo del comentario');

-- Dani se suma al hilo con dos comentarios seguidos: un solo aviso para Ana y Beto.
delete from public.notification_outbox;
select tests.as_user('00000000-0000-0000-0000-0000000000d4');
insert into public.item_comments (item_id, household_id, body) values ('aaaaaaaa-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'Yo prefiero blanco');
insert into public.item_comments (item_id, household_id, body) values ('aaaaaaaa-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'Pero el integral sirve');
select tests.as_admin();
update public.notification_outbox set created_at = now() - interval '1 minute';
set local role service_role;
create temp table cc2 as select * from public.claim_notifications();
reset role;
select is((select array_agg(recipient_id order by recipient_id) from cc2),
  array['00000000-0000-0000-0000-0000000000a1'::uuid, '00000000-0000-0000-0000-0000000000b2'::uuid], 'el hilo avisa a quienes ya participaron, menos a quien comenta');
select is((select max(comment_count) from cc2), 2, 'dos comentarios seguidos se juntan en un aviso');
select is((select max(comment_preview) from cc2), 'Pero el integral sirve',
  'la vista previa es la del último');

-- Preferencias: Ana apaga los avisos de comentarios.
delete from public.notification_outbox;
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.notification_prefs (id, comments) values ('00000000-0000-0000-0000-0000000000a1', false);
select tests.as_user('00000000-0000-0000-0000-0000000000d4');
insert into public.item_comments (item_id, household_id, body) values ('aaaaaaaa-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'Otro más');
select tests.as_admin();
update public.notification_outbox set created_at = now() - interval '1 minute';
set local role service_role;
create temp table cc3 as select * from public.claim_notifications();
reset role;
select is((select array_agg(recipient_id) from cc3), array['00000000-0000-0000-0000-0000000000b2'::uuid],
  'con los avisos de comentarios apagados Ana no recibe nada, Beto sí');

-- Un comentario borrado antes de mandarse no se anuncia.
delete from public.notification_outbox;
select tests.as_user('00000000-0000-0000-0000-0000000000d4');
insert into public.item_comments (id, item_id, household_id, body)
values ('c0c0c0c0-0000-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'Me arrepentí');
update public.item_comments set deleted_at = now() where id = 'c0c0c0c0-0000-0000-0000-000000000009';
select tests.as_admin();
update public.notification_outbox set created_at = now() - interval '1 minute';
set local role service_role;
select is((select count(*)::int from public.claim_notifications()), 0,
  'un comentario borrado antes de mandarse no avisa a nadie');
reset role;

select * from finish();
rollback;

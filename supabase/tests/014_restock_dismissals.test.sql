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

select plan(17);

insert into auth.users (id, email, instance_id, aud, role)
select u.id, u.email, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'
from (values
  ('00000000-0000-0000-0000-0000000000a1'::uuid, 'ana@example.com'),
  ('00000000-0000-0000-0000-0000000000b2'::uuid, 'beto@example.com'),
  ('00000000-0000-0000-0000-0000000000c3'::uuid, 'carla@example.com')
) as u(id, email);
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select public.create_household('Familia', 'Casa', '11111111-1111-1111-1111-111111111111');
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select public.create_household('Otra', 'Depa', '22222222-2222-2222-2222-222222222222');
select tests.as_admin();
insert into public.household_members (household_id, user_id, role) values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000b2', 'member');

select tests.as_user('00000000-0000-0000-0000-0000000000b2');
select lives_ok($$ insert into public.restock_dismissals (id, household_id, item_name)
  values ('d0d0d0d0-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Plátano  Macho') $$,
  'un miembro descarta una sugerencia');
select is((select item_key from public.restock_dismissals where id = 'd0d0d0d0-0000-0000-0000-000000000001'),
  'platano macho', 'la clave del producto la calcula el servidor');
select is((select dismissed_by from public.restock_dismissals where id = 'd0d0d0d0-0000-0000-0000-000000000001'),
  '00000000-0000-0000-0000-0000000000b2'::uuid, 'queda a nombre de quien descartó');
select is((select dismissed_on from public.restock_dismissals where id = 'd0d0d0d0-0000-0000-0000-000000000001'),
  (now() at time zone 'America/Mexico_City')::date, 'el día lo pone el servidor');
select lives_ok($$ insert into public.restock_dismissals (household_id, item_name, item_key, dismissed_on)
  values ('11111111-1111-1111-1111-111111111111', 'Leche', 'otra-clave', '2000-01-01') $$, 'un cliente no puede imponer clave ni fecha…');
select is((select item_key from public.restock_dismissals where item_name = 'Leche'), 'leche',
  '…el servidor la reemplaza');
select is((select dismissed_on from public.restock_dismissals where item_name = 'Leche'),
  (now() at time zone 'America/Mexico_City')::date, '…y la fecha también');
select throws_ok($$ insert into public.restock_dismissals (household_id, item_name, dismissed_by)
  values ('11111111-1111-1111-1111-111111111111', 'Pan', '00000000-0000-0000-0000-0000000000a1') $$, '42501', null, 'no se puede descartar a nombre de otra persona');
select throws_ok($$ insert into public.restock_dismissals (household_id, item_name) values ('22222222-2222-2222-2222-222222222222', 'Pan') $$,
  '42501', null, 'no se puede descartar en otro hogar');
select throws_ok($$ insert into public.restock_dismissals (household_id, item_name) values ('11111111-1111-1111-1111-111111111111', '***') $$,
  '23514', null, 'un nombre sin letras ni números se rechaza');
select throws_ok($$ insert into public.restock_dismissals (household_id, item_name) values ('11111111-1111-1111-1111-111111111111', '   ') $$,
  '23514', null, 'un nombre vacío se rechaza');
select throws_ok($$ update public.restock_dismissals set item_name = 'x' $$, '42501', null, 'los descartes no se editan');
select throws_ok($$ delete from public.restock_dismissals $$, '42501', null, 'ni se borran');

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.restock_dismissals), 2, 'el resto del hogar ve los descartes');
select tests.as_user('00000000-0000-0000-0000-0000000000c3');
select is((select count(*)::int from public.restock_dismissals), 0, 'otro hogar no los ve');
select tests.as_anon();
select throws_ok($$ select * from public.restock_dismissals $$, '42501', null, 'anon no los lee');

select tests.as_admin();
update public.restock_dismissals set created_at = now() - interval '200 days' where item_name = 'Leche';
set local role service_role;
select public.purge_restock_dismissals();
reset role;
select is((select count(*)::int from public.restock_dismissals), 1, 'los descartes de más de 120 días se purgan');

select * from finish();
rollback;

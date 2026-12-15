begin;
create extension if not exists pgtap with schema extensions;

select plan(4);

insert into auth.users (id, email, instance_id, aud, role)
values ('00000000-0000-0000-0000-0000000000a1', 'ana@example.com',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

-- Como administrador (service role): crea el hogar y su owner.
insert into public.households (id, name, created_by)
values ('11111111-1111-1111-1111-111111111111', 'Prueba', '00000000-0000-0000-0000-0000000000a1');
insert into public.household_members (household_id, user_id, role)
values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000a1', 'owner');

select throws_ok(
  $$ delete from public.household_members where household_id = '11111111-1111-1111-1111-111111111111' $$,
  'P0001', null, 'sigue prohibido dejar un hogar sin owner');

select throws_ok(
  $$ delete from auth.users where id = '00000000-0000-0000-0000-0000000000a1' $$,
  'P0001', null, 'borrar la cuenta del último owner a pelo sigue prohibido (solo delete_my_account resuelve los hogares antes)');

select lives_ok(
  $$ delete from public.households where id = '11111111-1111-1111-1111-111111111111' $$,
  'borrar el hogar completo arrastra a sus miembros');

select is(
  (select count(*)::int from public.household_members), 0, 'no quedan miembros huérfanos');

select * from finish();
rollback;

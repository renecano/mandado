begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

-- Dos usuarios; el trigger crea sus perfiles.
insert into auth.users (id, email, instance_id, aud, role)
values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b2', 'beto@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

select is((select count(*)::int from public.profiles), 2, 'el trigger crea un perfil por usuario');
select is(
  (select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'),
  'ana', 'el nombre inicial sale de la parte local del correo');
select matches(
  (select avatar_color from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'),
  '^#[0-9A-F]{6}$', 'el color del avatar es hexadecimal');

-- Ana autenticada
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

select is((select count(*)::int from public.profiles), 1, 'Ana solo ve su propio perfil');

update public.profiles set display_name = 'Ana María' where id = '00000000-0000-0000-0000-0000000000a1';
select is(
  (select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'),
  'Ana María', 'Ana edita su nombre');

update public.profiles set display_name = 'Hackeado' where id = '00000000-0000-0000-0000-0000000000b2';
select is(
  (select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000000b2'),
  null, 'Ana no ve ni edita el perfil de Beto');

select throws_ok(
  $$ update public.profiles set display_name = '   ' where id = '00000000-0000-0000-0000-0000000000a1' $$,
  '23514', null, 'nombre vacío rechazado');

select throws_ok(
  $$ insert into public.profiles (id, display_name, avatar_color)
     values (gen_random_uuid(), 'X', '#000000') $$,
  '42501', null, 'no se puede insertar un perfil desde la API');

-- Anónimo
reset role;
set local role anon;
select throws_ok($$ select * from public.profiles $$, '42501', null, 'anon no puede leer perfiles');

select * from finish();
rollback;

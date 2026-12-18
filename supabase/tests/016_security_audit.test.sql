-- Auditoría de seguridad en el catálogo: pruebas que fallan si una migración futura abre algo por descuido.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

-- 1. Toda tabla de public tiene RLS.
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity),
  0, 'todas las tablas de public tienen RLS activada');

-- 2. anon no tiene ningún privilegio de tabla ni de secuencia en public.
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
      and has_table_privilege('anon', c.oid, 'select,insert,update,delete,truncate,references,trigger')),
  0, 'anon no tiene privilegios sobre ninguna tabla o vista de public');
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'S'
      and case when c.relkind = 'S' then has_sequence_privilege('anon', c.oid, 'usage,select,update') else false end),
  0, 'anon no tiene privilegios sobre secuencias de public');

-- authenticated solo puede usar select/insert/update/delete (TRUNCATE ignora RLS).
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
      and has_table_privilege('authenticated', c.oid, 'truncate,references,trigger')),
  0, 'authenticated no tiene TRUNCATE, REFERENCES ni TRIGGER en ninguna tabla de public');

-- 3. Ninguna política admite a anon ni a PUBLIC.
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and (roles && array['anon', 'public']::name[])),
  0, 'ninguna política de public aplica a anon o PUBLIC');

-- 4. Ninguna política es «using (true)» sin condición.
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and (qual = 'true' or with_check = 'true')),
  0, 'ninguna política deja pasar todo (true)');

-- 5. Funciones SECURITY DEFINER con search_path fijo (evita secuestro por esquemas).
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  0, 'toda función SECURITY DEFINER fija su search_path');

-- 6. Ni anon ni PUBLIC ejecutan funciones de public.
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and has_function_privilege('anon', p.oid, 'execute')),
  0, 'anon no puede ejecutar ninguna función de public');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and has_function_privilege('public', p.oid, 'execute')),
  0, 'PUBLIC no puede ejecutar ninguna función de public');

-- 7. Las funciones solo para el servidor no las ejecuta ninguna persona autenticada.
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('claim_notifications', 'dispatch_notifications', 'due_notification_groups', 'log_activity',
                        'purge_activity', 'purge_notifications', 'purge_restock_dismissals', 'release_notifications',
                        'remove_push_tokens')
      and has_function_privilege('authenticated', p.oid, 'execute')),
  0, 'las funciones internas del servidor no son ejecutables por authenticated');

-- 8. Las funciones de trigger no son ejecutables por authenticated (solo se disparan).
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and pg_get_function_result(p.oid) = 'trigger'
      and has_function_privilege('authenticated', p.oid, 'execute')),
  0, 'las funciones de trigger no son ejecutables por authenticated');

-- 9. Las funciones que la app sí llama siguen disponibles para authenticated.
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('accept_invitation', 'create_household', 'create_invitation', 'delete_my_account',
                        'increment_item_quantity', 'list_invitations', 'register_push_token', 'restore_item',
                        'revoke_invitation', 'unregister_push_token', 'is_household_member', 'is_household_owner',
                        'shares_household_with', 'store_usable_in', 'item_key', 'is_erasing')
      and has_function_privilege('authenticated', p.oid, 'execute')),
  16, 'las 16 funciones que usan la app y las políticas siguen ejecutables por authenticated');

select * from finish();
rollback;

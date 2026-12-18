-- Auditoría de seguridad (2026-12): cierra la superficie de funciones.
--
-- Hallazgo: Postgres da EXECUTE a PUBLIC en toda función nueva, así que `anon` podía ejecutar por la API
-- (PostgREST) `item_key` y `pick_avatar_color`, y PUBLIC conserva EXECUTE sobre las funciones de trigger. Ninguna
-- expone datos (son puras o solo se pueden llamar como trigger), pero la superficie pública debe ser la mínima.
--
-- Segundo hallazgo: `authenticated` tenía TRUNCATE sobre `profiles` (una concesión por defecto olvidada). La API no
-- expone TRUNCATE, así que no era explotable por ahí, pero TRUNCATE ignora RLS; se revoca junto con REFERENCES y
-- TRIGGER, que ninguna persona usuaria necesita.
--
-- Qué hace:
--   1. Quita EXECUTE a PUBLIC y a anon en todas las funciones de `public`.
--   2. Devuelve EXECUTE a `authenticated` solo en lo que la app o las políticas RLS invocan como persona
--      autenticada (el resto de funciones definer ya estaba revocado a mano en su migración).
--   3. Evita que las funciones futuras nazcan ejecutables por anon (privilegios por defecto del esquema).
--      PUBLIC no se puede quitar por esquema; lo vigila la prueba supabase/tests/016_security_audit.test.sql.
--
-- Los triggers no necesitan EXECUTE al dispararse (solo al crearlos), y las funciones definer llaman a sus
-- ayudantes con los privilegios de su dueño, por eso esto no rompe el alta de usuarios ni los guardas.
revoke execute on all functions in schema public from public, anon;

grant execute on function
  public.accept_invitation(text),
  public.create_household(text, text, uuid),
  public.create_invitation(uuid),
  public.delete_my_account(),
  public.increment_item_quantity(uuid, numeric, uuid),
  public.is_erasing(),
  public.is_household_member(uuid),
  public.is_household_owner(uuid),
  public.item_key(text),
  public.list_invitations(uuid),
  public.register_push_token(text, text),
  public.restore_item(uuid),
  public.revoke_invitation(uuid),
  public.shares_household_with(uuid),
  public.store_usable_in(uuid, uuid),
  public.unregister_push_token(text)
to authenticated;

-- Las funciones de trigger solo las dispara Postgres: nadie necesita EXECUTE sobre ellas.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and pg_get_function_result(p.oid) = 'trigger'
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;

-- Lo nuevo nace cerrado: cada función de la API debe darse a `authenticated` de forma explícita.
alter default privileges in schema public revoke execute on functions from anon, authenticated;

revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;
revoke all on all sequences in schema public from anon;

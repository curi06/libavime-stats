-- =====================================================================
-- PROPUESTA · NO APLICAR sin autorización expresa de EMMI
-- Auditoría de membresías v1.0, hallazgo R-1 (posible CRÍTICO)
--
-- Está fuera de supabase/migraciones a propósito: no forma parte del
-- pase hasta que se cumplan las dos condiciones siguientes.
--   1. EMMI ejecutó en PRODUCCIÓN las consultas R-1a y R-1b de
--      supabase/SEGURIDAD_MEMBRESIAS.md (sección 3) y se revisó el
--      resultado.
--   2. Se probó antes en PRUEBAS con libavime-admin (pantalla Usuarios).
--
-- Qué hace:
--   * Quita a anon la escritura en admin_usuarios (ningún flujo legítimo
--     escribe en esa tabla sin sesión).
--   * Añade políticas RESTRICTIVAS: insertar, actualizar o borrar en
--     admin_usuarios exige ser Administrador activo de LIBAVIME
--     (es_administrador()). Las políticas permisivas que existan siguen
--     ahí, pero ya no bastan por sí solas.
--   * La lectura no cambia (libavime-admin lee el perfil propio en
--     lib/admin-user.ts).
--
-- Por qué no bloquea a administradores legítimos:
--   * libavime-admin solo ACTUALIZA admin_usuarios desde el navegador
--     (app/usuarios/page.tsx:233) y esa pantalla es solo para
--     administradores; no inserta ni borra (las altas se hacen desde la
--     consola de Supabase, que no pasa por RLS).
--   * es_administrador() es SECURITY DEFINER: no se llama a sí misma a
--     través de RLS.
--
-- Riesgo que NO cubre: un Administrador de LIBAVIME sigue pudiendo
-- cambiar cualquier fila, incluida la suya. Es el comportamiento actual
-- de libavime-admin (su bloqueo de la cuenta propia es solo de interfaz).
--
-- Reversión:
--   drop policy if exists admin_usuarios_insertar_solo_admin on public.admin_usuarios;
--   drop policy if exists admin_usuarios_actualizar_solo_admin on public.admin_usuarios;
--   drop policy if exists admin_usuarios_borrar_solo_admin on public.admin_usuarios;
--   grant insert, update, delete on public.admin_usuarios to anon;   -- solo si existía antes
-- =====================================================================

begin;

revoke insert, update, delete on public.admin_usuarios from anon;

drop policy if exists admin_usuarios_insertar_solo_admin on public.admin_usuarios;
create policy admin_usuarios_insertar_solo_admin on public.admin_usuarios
  as restrictive for insert to authenticated
  with check (public.es_administrador());

drop policy if exists admin_usuarios_actualizar_solo_admin on public.admin_usuarios;
create policy admin_usuarios_actualizar_solo_admin on public.admin_usuarios
  as restrictive for update to authenticated
  using (public.es_administrador())
  with check (public.es_administrador());

drop policy if exists admin_usuarios_borrar_solo_admin on public.admin_usuarios;
create policy admin_usuarios_borrar_solo_admin on public.admin_usuarios
  as restrictive for delete to authenticated
  using (public.es_administrador());

commit;

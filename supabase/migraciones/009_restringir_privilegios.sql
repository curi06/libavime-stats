-- =====================================================================
-- Quinteto Pro · 009 · Restringir privilegios de las tablas de plataforma
--
-- Retira a PUBLIC, anon y authenticated los privilegios que el sitio no
-- usa en las cuatro tablas creadas por 002: TRUNCATE (la RLS no lo
-- limita), REFERENCES y TRIGGER (permiten crear objetos dependientes).
-- Conserva los permisos de 002/003:
--   ligas: SELECT para anon y authenticated; UPDATE de columnas de
--          presentación y configuracion para authenticated.
--   miembros_liga: SELECT, INSERT, UPDATE y DELETE para authenticated.
--   administradores_plataforma y solicitudes_liga: SELECT para authenticated.
--   service_role: todos los privilegios (002 L352).
-- Al revocar el privilegio de tabla se revocan también los de columna.
-- No quita privilegios heredados de otros roles: los anticipa P-O
-- (a_prohibidos_no_revocables) y los bloquea G-F (F-5).
-- =====================================================================

begin;

revoke truncate, references, trigger
  on table public.ligas, public.miembros_liga,
           public.administradores_plataforma, public.solicitudes_liga
  from public, anon, authenticated;

commit;

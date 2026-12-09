-- =====================================================================
-- Quinteto Pro · 017 · Privilegios de las tablas nuevas (012 y 014)
--
-- En producción, los privilegios por defecto del esquema public dan TODO
-- (incluido TRUNCATE, REFERENCES y TRIGGER) a anon y authenticated en cada
-- tabla nueva (paso 0 del 2026-12-09). En PRUEBAS no ocurre. La RLS ya
-- impide leer y escribir filas, pero TRUNCATE no pasa por la RLS: se aplica
-- el mismo criterio que la 009 y se dejan solo los permisos que la
-- aplicación usa (los mismos que se ensayaron en PRUEBAS).
-- Idempotente. Se aplica después de la 016 (o justo después de la 014).
-- =====================================================================

begin;

revoke all on table public.planes, public.suscripciones, public.plataforma_configuracion,
                    public.auditoria, public.notificaciones, public.pagos
  from public, anon, authenticated;
revoke all on sequence public.auditoria_id_seq, public.notificaciones_id_seq
  from public, anon, authenticated;

-- Lo que la aplicación usa (igual que 012 y 014); la RLS decide las filas.
grant select on public.planes to anon, authenticated;
grant insert, update, delete on public.planes to authenticated;                 -- RLS: solo plataforma
grant select on public.suscripciones to authenticated;                          -- RLS: admins de la liga
grant select, insert, update on public.plataforma_configuracion to authenticated; -- RLS: solo plataforma
grant select on public.auditoria to authenticated;                              -- RLS: solo plataforma
grant select on public.notificaciones to authenticated;                         -- RLS: admins de la liga
grant select on public.pagos to authenticated;                                  -- RLS: admins de la liga

grant all on public.planes, public.suscripciones, public.plataforma_configuracion,
             public.auditoria, public.notificaciones, public.pagos to service_role;
grant usage, select on sequence public.auditoria_id_seq, public.notificaciones_id_seq to service_role;

commit;

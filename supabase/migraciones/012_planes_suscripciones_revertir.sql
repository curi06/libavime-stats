-- =====================================================================
-- Quinteto Pro · Reversión de la 012 (planes y suscripciones)
-- Quita tablas, funciones, trigger y columnas nuevas. Borra los datos de
-- esas tablas nuevas (catálogo, suscripciones, configuración, auditoría,
-- notificaciones) y las marcas "activo"/"plan_deseado". No toca el resto.
-- =====================================================================

begin;

drop function if exists public.resumen_plataforma();
drop function if exists public.resumen_plan(uuid);
drop function if exists public.consumo_liga(uuid);
drop function if exists public.estado_suscripcion(uuid);
drop function if exists public.plan_de_liga(uuid);
drop function if exists public.datos_pago();

drop trigger if exists crear_suscripcion_inicial on public.ligas;
drop function if exists public.crear_suscripcion_inicial();

drop table if exists public.notificaciones;
drop table if exists public.auditoria;
drop table if exists public.plataforma_configuracion;
drop table if exists public.suscripciones;
drop table if exists public.planes;

alter table public.solicitudes_liga drop constraint if exists solicitudes_liga_plan_deseado_check;
alter table public.solicitudes_liga drop column if exists plan_deseado;
alter table public.jugadores drop column if exists activo;
alter table public.equipos drop column if exists activo;

drop function if exists public.hoy_rd();

commit;

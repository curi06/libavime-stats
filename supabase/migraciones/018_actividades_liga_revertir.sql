-- =====================================================================
-- Quinteto Pro · Reversión de la 018 (actividades del año)
-- ⚠️ Borra la tabla y todas las actividades registradas.
-- =====================================================================

begin;

drop table if exists public.actividades_liga;
drop function if exists public.actividad_actualizada();

commit;

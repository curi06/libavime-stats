-- =====================================================================
-- Quinteto Pro · 019 · Privilegios de las tablas de la tesorería
--
-- Paso previo a la unificación de la tesorería (etapa U1). En producción
-- (consulta del 2026-12-09) anon y authenticated tienen TODOS los
-- privilegios, incluido TRUNCATE, en las 11 tablas admin_* que usa la
-- aplicación de tesorería (libavime-admin). La RLS ya limita las filas,
-- pero TRUNCATE, REFERENCES y TRIGGER no pasan por la RLS: mismo criterio
-- que la 009 y la 017.
--
-- Se conserva lo que se usa:
--   anon: solo SELECT en admin_temporadas (selector de temporada de las
--         páginas públicas de Quinteto Pro; la RLS decide qué filas).
--   authenticated: SELECT, INSERT, UPDATE y DELETE (la tesorería escribe
--         desde el navegador; la RLS por rol decide).
--   service_role: sin cambios.
-- No cambia políticas, funciones ni datos. Idempotente.
-- =====================================================================

begin;

revoke all on table
  public.admin_temporadas, public.admin_usuarios, public.admin_cuentas, public.admin_categorias,
  public.admin_cuotas, public.admin_pagos, public.admin_ingresos, public.admin_egresos,
  public.admin_actividades, public.admin_asistencias, public.admin_integrantes
  from public, anon;

revoke truncate, references, trigger on table
  public.admin_temporadas, public.admin_usuarios, public.admin_cuentas, public.admin_categorias,
  public.admin_cuotas, public.admin_pagos, public.admin_ingresos, public.admin_egresos,
  public.admin_actividades, public.admin_asistencias, public.admin_integrantes
  from authenticated;

grant select on public.admin_temporadas to anon;
grant select, insert, update, delete on table
  public.admin_temporadas, public.admin_usuarios, public.admin_cuentas, public.admin_categorias,
  public.admin_cuotas, public.admin_pagos, public.admin_ingresos, public.admin_egresos,
  public.admin_actividades, public.admin_asistencias, public.admin_integrantes
  to authenticated;

commit;

select jsonb_build_object(
  'truncate_abierto', (select coalesce(jsonb_agg(t), '[]'::jsonb) from unnest(array[
      'public.admin_temporadas','public.admin_usuarios','public.admin_cuentas','public.admin_categorias',
      'public.admin_cuotas','public.admin_pagos','public.admin_ingresos','public.admin_egresos',
      'public.admin_actividades','public.admin_asistencias','public.admin_integrantes']) t
    where has_table_privilege('anon', t, 'TRUNCATE') or has_table_privilege('authenticated', t, 'TRUNCATE')),
  'anon_lee_temporadas', has_table_privilege('anon', 'public.admin_temporadas', 'SELECT'),
  'anon_lee_pagos', has_table_privilege('anon', 'public.admin_pagos', 'SELECT'),
  'auth_escribe_pagos', has_table_privilege('authenticated', 'public.admin_pagos', 'INSERT')
) as v;

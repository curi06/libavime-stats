-- =====================================================================
-- Quinteto Pro · 022 · Permisos de service_role en la tesorería
--
-- La 019 quitó a PUBLIC los privilegios de las tablas de la tesorería. En
-- PRUEBAS, service_role (la llave del servidor) los recibía solo a través
-- de PUBLIC en las 9 tablas de finanzas y operación, y los perdió. Hoy
-- ningún código las usa con esa llave, pero el servidor de Quinteto Pro
-- debe poder hacerlo (mismo criterio que la 017: service_role con todo).
-- Idempotente; en producción no cambia nada si ya los tenía directamente.
-- =====================================================================

begin;

do $$
declare
  v_tabla text;
  v_secuencia text;
begin
  foreach v_tabla in array array[
    'admin_cuentas', 'admin_categorias', 'admin_integrantes', 'admin_cuotas', 'admin_pagos',
    'admin_ingresos', 'admin_egresos', 'admin_actividades', 'admin_asistencias',
    'admin_temporadas', 'admin_usuarios'
  ] loop
    execute format('grant all on table public.%I to service_role', v_tabla);
    v_secuencia := pg_get_serial_sequence('public.' || v_tabla, 'id');
    if v_secuencia is not null then
      execute format('grant usage, select, update on sequence %s to service_role', v_secuencia);
      execute format('grant usage, select on sequence %s to authenticated', v_secuencia);
    end if;
  end loop;
end
$$;

commit;

select jsonb_object_agg(t, has_table_privilege('service_role', t, 'INSERT')) as v
from unnest(array['public.admin_cuentas','public.admin_categorias','public.admin_integrantes','public.admin_cuotas',
                  'public.admin_pagos','public.admin_ingresos','public.admin_egresos','public.admin_actividades',
                  'public.admin_asistencias','public.admin_temporadas','public.admin_usuarios']) t;

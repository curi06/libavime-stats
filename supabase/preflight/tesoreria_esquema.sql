-- =====================================================================
-- Quinteto Pro · Esquema de la tesorería (SOLO LECTURA)
--
-- Para la unificación de la tesorería (etapa U1): devuelve la estructura
-- de las tablas admin_* que usa libavime-admin (columnas, restricciones,
-- índices, triggers, RLS, políticas y privilegios) y cuántas filas tiene
-- cada una. NO devuelve el contenido de ninguna fila ni datos de personas.
-- Se ejecuta en modo read_only y solo con autorización expresa de EMMI.
-- =====================================================================

with tablas as (
  select c.oid, c.relname
  from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    and c.relname in ('admin_temporadas', 'admin_usuarios', 'admin_cuentas', 'admin_categorias',
                      'admin_cuotas', 'admin_pagos', 'admin_ingresos', 'admin_egresos',
                      'admin_actividades', 'admin_asistencias', 'admin_integrantes')
)
select jsonb_object_agg(t.relname, jsonb_build_object(
  'filas', (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', t.relname), false, true, '')))[1]::text::bigint,
  'columnas', (select jsonb_agg(jsonb_build_object(
      'nombre', a.attname, 'tipo', format_type(a.atttypid, a.atttypmod),
      'nulo', not a.attnotnull, 'defecto', pg_get_expr(d.adbin, d.adrelid)) order by a.attnum)
    from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped),
  'restricciones', (select jsonb_agg(jsonb_build_object('nombre', conname, 'def', pg_get_constraintdef(oid)) order by conname)
    from pg_constraint where conrelid = t.oid),
  'indices', (select jsonb_agg(pg_get_indexdef(indexrelid)) from pg_index where indrelid = t.oid),
  'triggers', (select jsonb_agg(pg_get_triggerdef(g.oid)) from pg_trigger g where g.tgrelid = t.oid and not g.tgisinternal),
  'rls', (select relrowsecurity from pg_class where oid = t.oid),
  'politicas', (select jsonb_agg(jsonb_build_object('nombre', policyname, 'cmd', cmd, 'permisiva', permissive,
      'roles', roles::text, 'usando', qual, 'comprobando', with_check) order by policyname)
    from pg_policies where schemaname = 'public' and tablename = t.relname),
  'privilegios', jsonb_build_object(
    'anon', (select jsonb_agg(p) from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p
             where has_table_privilege('anon', t.oid, p)),
    'authenticated', (select jsonb_agg(p) from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p
             where has_table_privilege('authenticated', t.oid, p)))
)) ||
jsonb_build_object(
  -- Funciones que usan las políticas de esas tablas (definición completa)
  '_funciones', (select jsonb_object_agg(p.proname, pg_get_functiondef(p.oid))
    from pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname in ('es_administrador', 'usuario_puede_planilla', 'es_tesorero', 'rol_admin',
                        'puede_tesoreria', 'es_admin_liga', 'es_admin_plataforma')),
  -- Roles de admin_usuarios (solo conteos)
  '_roles_admin_usuarios', (select jsonb_object_agg(rol || case when activo then '' else ' (inactivo)' end, n)
    from (select rol, activo, count(*) n from public.admin_usuarios group by 1, 2) q)
) as tesoreria
from tablas t;

-- Quinteto Pro · comprobación previa al pase de la tesorería (021–023).
-- SOLO LECTURA. Sin datos personales: solo conteos, nombres de objetos y el plan de LIBAVIME.
select jsonb_build_object(
  -- LIBAVIME conserva todos los beneficios (decisión de EMMI): debe estar en Liga Pro vigente.
  -- (La lectura de solo lectura no puede ejecutar estado_suscripcion/funciones_liga: se leen las tablas.)
  'libavime_plan', (select jsonb_build_object('plan', s.plan_codigo, 'ciclo', s.ciclo, 'vence_el', s.vence_el,
                      'plan_trae_tesoreria', 'tesoreria' = any (p.funciones))
                    from public.suscripciones s join public.planes p on p.codigo = s.plan_codigo
                    where s.liga_id = '00000000-0000-0000-0000-00000000a001'::uuid),
  'ligas_con_plan_tesoreria', (select count(*) from public.suscripciones s join public.planes p on p.codigo = s.plan_codigo
                    where 'tesoreria' = any (p.funciones)),
  -- Ya aplicado o no
  'columnas_liga_id', (select count(*) from information_schema.columns where table_schema = 'public' and column_name = 'liga_id'
     and table_name in ('admin_cuentas','admin_categorias','admin_integrantes','admin_cuotas','admin_pagos',
                        'admin_ingresos','admin_egresos','admin_actividades','admin_asistencias')),
  'funcion_rol_tesoreria', to_regprocedure('public.rol_tesoreria(uuid)') is not null,
  'roles_admitidos', (select pg_get_constraintdef(oid) from pg_constraint where conname = 'miembros_liga_rol_check'),
  'categorias_unicas', (select jsonb_agg(pg_get_constraintdef(oid)) from pg_constraint
     where conrelid = 'public.admin_categorias'::regclass and contype = 'u'),
  'categorias_duplicadas', (select count(*) from (select nombre, tipo from public.admin_categorias group by 1, 2 having count(*) > 1) d),
  -- Permisos de la llave del servidor (lo que corrige la 022)
  'service_role_insert', (select jsonb_object_agg(t, has_table_privilege('service_role', 'public.' || t, 'INSERT'))
     from unnest(array['admin_cuentas','admin_categorias','admin_integrantes','admin_cuotas','admin_pagos',
                       'admin_ingresos','admin_egresos','admin_actividades','admin_asistencias',
                       'admin_temporadas','admin_usuarios']) t),
  -- Políticas actuales (la 021 las sustituye)
  'politicas_por_tabla', (select jsonb_object_agg(tablename, n) from (select tablename, count(*) n from pg_policies
     where schemaname = 'public' and tablename like 'admin\_%' group by 1) q),
  'funciones_heredadas', (select jsonb_agg(proname order by proname) from pg_proc
     where pronamespace = 'public'::regnamespace and proname in ('es_tesorero','es_asistencia','es_consulta','es_administrador')),
  -- Volumen (para saber qué debe quedar igual después)
  'filas', jsonb_build_object(
     'cuentas', (select count(*) from public.admin_cuentas), 'categorias', (select count(*) from public.admin_categorias),
     'integrantes', (select count(*) from public.admin_integrantes), 'cuotas', (select count(*) from public.admin_cuotas),
     'pagos', (select count(*) from public.admin_pagos), 'ingresos', (select count(*) from public.admin_ingresos),
     'egresos', (select count(*) from public.admin_egresos), 'actividades', (select count(*) from public.admin_actividades),
     'asistencias', (select count(*) from public.admin_asistencias)),
  'roles_admin_usuarios', (select jsonb_object_agg(rol, n) from (select rol, count(*) n from public.admin_usuarios where activo group by 1) q),
  'integrantes_con_jugador_de_otra_liga', (select count(*) from public.admin_integrantes i join public.jugadores j on j.id = i.jugador_id
     where j.liga_id <> '00000000-0000-0000-0000-00000000a001'::uuid)
) as v;

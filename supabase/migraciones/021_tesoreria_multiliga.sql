-- =====================================================================
-- Quinteto Pro · 021 · Tesorería multi-liga (unificación, etapa U1)
--
-- Requiere 010 a 020. Ensayo solo en PRUEBAS; en producción solo con
-- autorización expresa de EMMI.
--
-- Decisiones de EMMI (2026-12-09): la tesorería pasa a Quinteto Pro para
-- todas las ligas con Liga Pro (función "tesoreria"; LIBAVIME por
-- cortesía); roles "Tesorero" y "Asistencia" en Miembros, que no cuentan
-- para los límites del plan.
--
-- 1. liga_id en las 9 tablas de la tesorería (por defecto LIBAVIME: lo que
--    ya existe y lo que siga creando la aplicación antigua queda en
--    LIBAVIME, así que la tesorería actual sigue funcionando igual).
-- 2. Coherencia: un registro no puede apuntar a otro de distinta liga.
-- 3. Roles Tesorero y Asistencia en miembros_liga.
-- 4. RLS por liga con el mismo reparto de permisos que la tesorería actual:
--    finanzas (cuentas, categorías, cuotas, pagos, ingresos, egresos):
--      ver Administrador/Tesorero/Consulta*, escribir Administrador/Tesorero.
--    operación (integrantes, actividades, asistencias):
--      ver Administrador/Asistencia/Tesorero/Consulta*, escribir
--      Administrador/Asistencia.
--    (*) "Consulta" de tesorería solo existe por la vía heredada de LIBAVIME
--    (admin_usuarios). Un miembro de Consulta de las estadísticas NO ve las
--    finanzas.
-- 5. Guardia de escritura de la 010/013 (liga suspendida o vencida).
-- No cambia admin_temporadas ni admin_usuarios. No borra datos.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Columna liga_id
-- ---------------------------------------------------------------------
do $$
declare
  v_tabla text;
begin
  foreach v_tabla in array array[
    'admin_cuentas', 'admin_categorias', 'admin_integrantes', 'admin_cuotas', 'admin_pagos',
    'admin_ingresos', 'admin_egresos', 'admin_actividades', 'admin_asistencias'
  ] loop
    execute format(
      'alter table public.%I add column if not exists liga_id uuid not null
         default ''00000000-0000-0000-0000-00000000a001''::uuid
         references public.ligas(id) on delete cascade', v_tabla);
    execute format('create index if not exists %I on public.%I (liga_id)', v_tabla || '_liga_idx', v_tabla);
  end loop;
end
$$;

-- ---------------------------------------------------------------------
-- 2. Coherencia entre ligas
-- ---------------------------------------------------------------------
create or replace function public.tesoreria_misma_liga()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  j jsonb := to_jsonb(new);
  v_liga uuid;
  v_ref record;
begin
  for v_ref in
    select * from (values
      ('temporada_id', 'admin_temporadas'),
      ('integrante_id', 'admin_integrantes'),
      ('cuenta_id', 'admin_cuentas'),
      ('categoria_id', 'admin_categorias'),
      ('cuota_id', 'admin_cuotas'),
      ('actividad_id', 'admin_actividades'),
      ('jugador_id', 'jugadores')
    ) as r(columna, tabla)
  loop
    if j ? v_ref.columna and j ->> v_ref.columna is not null then
      execute format('select liga_id from public.%I where id = $1', v_ref.tabla)
        into v_liga using (j ->> v_ref.columna)::bigint;
      if v_liga is distinct from new.liga_id then
        raise exception using errcode = 'P0001',
          message = format('TESORERIA_OTRA_LIGA: %s no pertenece a la misma liga', v_ref.columna);
      end if;
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.tesoreria_misma_liga() from public, anon, authenticated, service_role;

do $$
declare
  v_tabla text;
begin
  foreach v_tabla in array array[
    'admin_integrantes', 'admin_cuotas', 'admin_pagos', 'admin_ingresos', 'admin_egresos',
    'admin_actividades', 'admin_asistencias'
  ] loop
    execute format('drop trigger if exists tesoreria_misma_liga on public.%I', v_tabla);
    execute format('create trigger tesoreria_misma_liga before insert or update on public.%I
                    for each row execute function public.tesoreria_misma_liga()', v_tabla);
  end loop;
end
$$;

-- ---------------------------------------------------------------------
-- 3. Roles de tesorería en miembros_liga
-- ---------------------------------------------------------------------
alter table public.miembros_liga drop constraint if exists miembros_liga_rol_check;
alter table public.miembros_liga add constraint miembros_liga_rol_check
  check (rol in ('Administrador', 'Planilla', 'Consulta', 'Entrenador', 'Tesorero', 'Asistencia'));

-- ---------------------------------------------------------------------
-- 4. Permisos de tesorería por liga
-- ---------------------------------------------------------------------
-- Rol de la persona en la tesorería de una liga (null = sin acceso). La
-- tesorería es una función de Liga Pro; la plataforma siempre entra.
create or replace function public.rol_tesoreria(p_liga uuid)
returns text
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_rol text;
begin
  if auth.uid() is null then
    return null;
  end if;
  if public.es_admin_plataforma() then
    return 'Administrador';
  end if;
  if not ('tesoreria' = any (public.funciones_liga(p_liga))) then
    return null;
  end if;
  if public.es_admin_liga(p_liga) then
    return 'Administrador';
  end if;
  select m.rol into v_rol from public.miembros_liga m
  where m.liga_id = p_liga and m.usuario_id = auth.uid() and m.activo
    and m.rol in ('Tesorero', 'Asistencia');
  if v_rol is not null then
    return v_rol;
  end if;
  -- Vía heredada de LIBAVIME (aplicación de tesorería antigua).
  if p_liga = '00000000-0000-0000-0000-00000000a001'::uuid then
    select a.rol into v_rol from public.admin_usuarios a
    where a.id = auth.uid() and a.activo and a.rol in ('Tesorero', 'Asistencia', 'Consulta');
    return v_rol;
  end if;
  return null;
end;
$$;

create or replace function public.tesoreria_puede(p_liga uuid, p_area text, p_escribir boolean)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select case p_area
    when 'finanzas' then
      case when p_escribir then public.rol_tesoreria(p_liga) in ('Administrador', 'Tesorero')
           else public.rol_tesoreria(p_liga) in ('Administrador', 'Tesorero', 'Consulta') end
    when 'operacion' then
      case when p_escribir then public.rol_tesoreria(p_liga) in ('Administrador', 'Asistencia')
           else public.rol_tesoreria(p_liga) in ('Administrador', 'Asistencia', 'Tesorero', 'Consulta') end
    else false
  end;
$$;

revoke all on function public.rol_tesoreria(uuid) from public, anon;
revoke all on function public.tesoreria_puede(uuid, text, boolean) from public, anon;
grant execute on function public.rol_tesoreria(uuid) to authenticated, service_role;
grant execute on function public.tesoreria_puede(uuid, text, boolean) to authenticated, service_role;

-- Políticas nuevas (se quitan las anteriores, globales y sin liga)
do $$
declare
  v_tabla text;
  v_area text;
  v_pol record;
begin
  for v_tabla, v_area in
    select * from (values
      ('admin_cuentas', 'finanzas'), ('admin_categorias', 'finanzas'), ('admin_cuotas', 'finanzas'),
      ('admin_pagos', 'finanzas'), ('admin_ingresos', 'finanzas'), ('admin_egresos', 'finanzas'),
      ('admin_integrantes', 'operacion'), ('admin_actividades', 'operacion'), ('admin_asistencias', 'operacion')
    ) as t(tabla, area)
  loop
    for v_pol in select policyname from pg_policies where schemaname = 'public' and tablename = v_tabla loop
      execute format('drop policy %I on public.%I', v_pol.policyname, v_tabla);
    end loop;
    execute format('alter table public.%I enable row level security', v_tabla);
    execute format('create policy tesoreria_ver on public.%I for select to authenticated
                    using (public.tesoreria_puede(liga_id, %L, false))', v_tabla, v_area);
    execute format('create policy tesoreria_crear on public.%I for insert to authenticated
                    with check (public.tesoreria_puede(liga_id, %L, true))', v_tabla, v_area);
    execute format('create policy tesoreria_editar on public.%I for update to authenticated
                    using (public.tesoreria_puede(liga_id, %L, true))
                    with check (public.tesoreria_puede(liga_id, %L, true))', v_tabla, v_area, v_area);
    execute format('create policy tesoreria_borrar on public.%I for delete to authenticated
                    using (public.tesoreria_puede(liga_id, %L, true))', v_tabla, v_area);
  end loop;
end
$$;

-- ---------------------------------------------------------------------
-- 5. Guardia de escritura (liga suspendida o en solo lectura)
-- ---------------------------------------------------------------------
do $$
declare
  v_tabla text;
begin
  foreach v_tabla in array array[
    'admin_cuentas', 'admin_categorias', 'admin_integrantes', 'admin_cuotas', 'admin_pagos',
    'admin_ingresos', 'admin_egresos', 'admin_actividades', 'admin_asistencias'
  ] loop
    execute format('drop trigger if exists zz_bloquear_escritura_liga_inactiva on public.%I', v_tabla);
    execute format('create trigger zz_bloquear_escritura_liga_inactiva before insert or update or delete
                    on public.%I for each row execute function public.bloquear_escritura_liga_inactiva()', v_tabla);
  end loop;
end
$$;

commit;

select jsonb_build_object(
  'columnas_liga', (select count(*) from information_schema.columns where table_schema = 'public' and column_name = 'liga_id'
     and table_name in ('admin_cuentas','admin_categorias','admin_integrantes','admin_cuotas','admin_pagos',
                        'admin_ingresos','admin_egresos','admin_actividades','admin_asistencias')),
  'filas_fuera_de_libavime', (select sum(n) from (
     select count(*) n from public.admin_cuentas where liga_id <> '00000000-0000-0000-0000-00000000a001'
     union all select count(*) from public.admin_categorias where liga_id <> '00000000-0000-0000-0000-00000000a001'
     union all select count(*) from public.admin_integrantes where liga_id <> '00000000-0000-0000-0000-00000000a001') q),
  'politicas_por_tabla', (select jsonb_object_agg(tablename, n) from (select tablename, count(*) n from pg_policies
     where schemaname = 'public' and tablename in ('admin_cuentas','admin_categorias','admin_integrantes','admin_cuotas',
     'admin_pagos','admin_ingresos','admin_egresos','admin_actividades','admin_asistencias') group by 1) q),
  'roles_admitidos', (select pg_get_constraintdef(oid) from pg_constraint where conname = 'miembros_liga_rol_check')
) as v;

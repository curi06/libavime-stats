-- =====================================================================
-- Quinteto Pro · Reversión de la 021 (tesorería multi-liga)
-- ⚠️ Borra la columna liga_id de las 9 tablas: lo que pertenezca a ligas
-- distintas de LIBAVIME se BORRA antes (la tesorería antigua es solo de
-- LIBAVIME). Borra las membresías con rol Tesorero o Asistencia.
-- Vuelve a crear las políticas que había en producción el 2026-12-09
-- (leídas con supabase/preflight/tesoreria_esquema.sql). Si en este
-- proyecto no existen las funciones es_tesorero/es_asistencia/es_consulta
-- (caso de PRUEBAS, que no tenía políticas), las tablas quedan sin
-- políticas, como estaban.
-- =====================================================================

begin;

do $$
declare
  v_tabla text;
  v_pol record;
begin
  foreach v_tabla in array array['admin_cuentas', 'admin_categorias', 'admin_integrantes', 'admin_cuotas', 'admin_pagos', 'admin_ingresos', 'admin_egresos', 'admin_actividades', 'admin_asistencias'] loop
    for v_pol in select policyname from pg_policies where schemaname = 'public' and tablename = v_tabla loop
      execute format('drop policy %I on public.%I', v_pol.policyname, v_tabla);
    end loop;
    execute format('drop trigger if exists tesoreria_misma_liga on public.%I', v_tabla);
    execute format('drop trigger if exists zz_bloquear_escritura_liga_inactiva on public.%I', v_tabla);
  end loop;
end
$$;

-- Datos de otras ligas (en orden de dependencias) y columna liga_id
delete from public.admin_asistencias where liga_id <> '00000000-0000-0000-0000-00000000a001';
delete from public.admin_pagos where liga_id <> '00000000-0000-0000-0000-00000000a001';
delete from public.admin_cuotas where liga_id <> '00000000-0000-0000-0000-00000000a001';
delete from public.admin_ingresos where liga_id <> '00000000-0000-0000-0000-00000000a001';
delete from public.admin_egresos where liga_id <> '00000000-0000-0000-0000-00000000a001';
delete from public.admin_actividades where liga_id <> '00000000-0000-0000-0000-00000000a001';
delete from public.admin_integrantes where liga_id <> '00000000-0000-0000-0000-00000000a001';
delete from public.admin_cuentas where liga_id <> '00000000-0000-0000-0000-00000000a001';
delete from public.admin_categorias where liga_id <> '00000000-0000-0000-0000-00000000a001';
do $$
declare
  v_tabla text;
begin
  foreach v_tabla in array array['admin_cuentas', 'admin_categorias', 'admin_integrantes', 'admin_cuotas', 'admin_pagos', 'admin_ingresos', 'admin_egresos', 'admin_actividades', 'admin_asistencias'] loop
    execute format('alter table public.%I drop column if exists liga_id', v_tabla);
  end loop;
end
$$;

-- Políticas originales de producción (solo si existen sus funciones)
do $$
begin
  if to_regprocedure('public.es_tesorero()') is not null
     and to_regprocedure('public.es_asistencia()') is not null
     and to_regprocedure('public.es_consulta()') is not null then
    execute 'create policy "admin_cuentas_delete" on public.admin_cuentas for delete to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)));
create policy "admin_cuentas_insert" on public.admin_cuentas for insert to authenticated
  with check ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)));
create policy "admin_cuentas_select" on public.admin_cuentas for select to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero) OR ( SELECT es_consulta() AS es_consulta)));
create policy "admin_cuentas_update" on public.admin_cuentas for update to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)))
  with check ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)));
create policy "admin_categorias_delete" on public.admin_categorias for delete to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)));
create policy "admin_categorias_insert" on public.admin_categorias for insert to authenticated
  with check ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)));
create policy "admin_categorias_select" on public.admin_categorias for select to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero) OR ( SELECT es_consulta() AS es_consulta)));
create policy "admin_categorias_update" on public.admin_categorias for update to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)))
  with check ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)));
create policy "admin_integrantes_delete" on public.admin_integrantes for delete to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_asistencia() AS es_asistencia)));
create policy "admin_integrantes_insert" on public.admin_integrantes for insert to authenticated
  with check ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_asistencia() AS es_asistencia)));
create policy "admin_integrantes_select" on public.admin_integrantes for select to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_asistencia() AS es_asistencia) OR ( SELECT es_tesorero() AS es_tesorero) OR ( SELECT es_consulta() AS es_consulta)));
create policy "admin_integrantes_update" on public.admin_integrantes for update to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_asistencia() AS es_asistencia)))
  with check ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_asistencia() AS es_asistencia)));
create policy "admin_cuotas_delete" on public.admin_cuotas for delete to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)));
create policy "admin_cuotas_insert" on public.admin_cuotas for insert to authenticated
  with check ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)));
create policy "admin_cuotas_select" on public.admin_cuotas for select to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero) OR ( SELECT es_consulta() AS es_consulta)));
create policy "admin_cuotas_update" on public.admin_cuotas for update to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)))
  with check ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)));
create policy "admin_pagos_delete" on public.admin_pagos for delete to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)));
create policy "admin_pagos_insert" on public.admin_pagos for insert to authenticated
  with check ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)));
create policy "admin_pagos_select" on public.admin_pagos for select to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero) OR ( SELECT es_consulta() AS es_consulta)));
create policy "admin_pagos_update" on public.admin_pagos for update to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)))
  with check ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)));
create policy "admin_ingresos_delete" on public.admin_ingresos for delete to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)));
create policy "admin_ingresos_insert" on public.admin_ingresos for insert to authenticated
  with check ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)));
create policy "admin_ingresos_select" on public.admin_ingresos for select to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero) OR ( SELECT es_consulta() AS es_consulta)));
create policy "admin_ingresos_update" on public.admin_ingresos for update to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)))
  with check ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)));
create policy "admin_egresos_delete" on public.admin_egresos for delete to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)));
create policy "admin_egresos_insert" on public.admin_egresos for insert to authenticated
  with check ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)));
create policy "admin_egresos_select" on public.admin_egresos for select to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero) OR ( SELECT es_consulta() AS es_consulta)));
create policy "admin_egresos_update" on public.admin_egresos for update to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)))
  with check ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_tesorero() AS es_tesorero)));
create policy "admin_actividades_delete" on public.admin_actividades for delete to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_asistencia() AS es_asistencia)));
create policy "admin_actividades_insert" on public.admin_actividades for insert to authenticated
  with check ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_asistencia() AS es_asistencia)));
create policy "admin_actividades_select" on public.admin_actividades for select to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_asistencia() AS es_asistencia) OR ( SELECT es_tesorero() AS es_tesorero) OR ( SELECT es_consulta() AS es_consulta)));
create policy "admin_actividades_update" on public.admin_actividades for update to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_asistencia() AS es_asistencia)))
  with check ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_asistencia() AS es_asistencia)));
create policy "admin_asistencias_delete" on public.admin_asistencias for delete to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_asistencia() AS es_asistencia)));
create policy "admin_asistencias_insert" on public.admin_asistencias for insert to authenticated
  with check ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_asistencia() AS es_asistencia)));
create policy "admin_asistencias_select" on public.admin_asistencias for select to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_asistencia() AS es_asistencia) OR ( SELECT es_tesorero() AS es_tesorero) OR ( SELECT es_consulta() AS es_consulta)));
create policy "admin_asistencias_update" on public.admin_asistencias for update to authenticated
  using ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_asistencia() AS es_asistencia)))
  with check ((( SELECT es_administrador() AS es_administrador) OR ( SELECT es_asistencia() AS es_asistencia)));';
  end if;
end
$$;

drop function if exists public.tesoreria_puede(uuid, text, boolean);
drop function if exists public.rol_tesoreria(uuid);
drop function if exists public.tesoreria_misma_liga();

-- Roles como en la 015
delete from public.miembros_liga where rol in ('Tesorero', 'Asistencia');
alter table public.miembros_liga drop constraint if exists miembros_liga_rol_check;
alter table public.miembros_liga add constraint miembros_liga_rol_check
  check (rol in ('Administrador', 'Planilla', 'Consulta', 'Entrenador'));

commit;

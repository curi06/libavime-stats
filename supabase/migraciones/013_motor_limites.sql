-- =====================================================================
-- Quinteto Pro · 013 · Motor de límites (Fase C de la especificación v1.2)
--
-- Requiere 010, 011 y 012. Ensayo solo en PRUEBAS; en producción solo con
-- autorización expresa de EMMI.
--
-- 1. Solo lectura por vencimiento: la guardia de escritura de la 010 (todas
--    las tablas con liga_id, también rutas con service_role) y la de Storage
--    rechazan escrituras cuando la suscripción está en solo_lectura. La
--    plataforma (EMMI) sigue pudiendo escribir.
-- 2. Límites: triggers en equipos, jugadores y miembros_liga lanzan
--    LIMITE_PLAN:<recurso>:<maximo> si la fila nueva (o reactivada) no cabe.
--    Editar o borrar lo existente sigue permitido aunque se esté por encima.
-- 3. Almacenamiento: política restrictiva de INSERT en storage.objects.
-- 4. Funciones del plan: funcion_habilitada() para las APIs y
--    funciones_liga() pública para la interfaz (PDF, menú).
-- Decisiones: 13 = B (solo PDF), 14 = lideratos incluidos y planilla
-- registra siempre. Estas dos son de interfaz y no tocan la base.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- Estado de escritura
-- ---------------------------------------------------------------------
create or replace function public.liga_puede_escribir(p_liga uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (select 1 from public.ligas l where l.id = p_liga and l.estado = 'activa')
     and public.estado_suscripcion(p_liga) <> 'solo_lectura';
$$;

-- La 010 ya bloquea ligas pendientes o suspendidas (también a la
-- plataforma). Aquí se añade el vencimiento, del que la plataforma sí queda
-- exenta para poder corregir datos o ampliar la suscripción.
create or replace function public.validar_liga_activa_para_escritura(p_liga uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_estado text;
begin
  if p_liga is null then
    raise exception using errcode = 'P0001', message = 'liga_no_activa: falta liga_id';
  end if;

  select l.estado into v_estado
  from public.ligas as l
  where l.id = p_liga
  for share;

  if not found or v_estado is distinct from 'activa' then
    raise exception using
      errcode = 'P0001',
      message = pg_catalog.format(
        'liga_no_activa: liga_id=%s estado=%s',
        p_liga,
        coalesce(v_estado, 'inexistente')
      );
  end if;

  if public.estado_suscripcion(p_liga) = 'solo_lectura'
     and not public.es_admin_plataforma() then
    raise exception using
      errcode = 'P0001',
      message = 'SOLO_LECTURA',
      hint = 'La suscripción de la liga venció; renueva el plan para volver a editar.';
  end if;
end;
$$;
revoke all on function public.validar_liga_activa_para_escritura(uuid)
  from public, anon, authenticated, service_role;

-- Storage: misma regla para archivos de liga.
create or replace function public.es_admin_liga_activa(p_liga uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.ligas as l
    where l.id = p_liga and l.estado = 'activa'
  )
  and public.es_admin_liga(p_liga)
  and (public.es_admin_plataforma() or public.estado_suscripcion(p_liga) <> 'solo_lectura');
$$;
revoke all on function public.es_admin_liga_activa(uuid)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Funciones del plan
-- ---------------------------------------------------------------------
-- Pública: qué funciones incluye el plan de una liga (sin estado ni
-- consumo). La usa la página pública de estadísticas para el PDF.
create or replace function public.funciones_liga(p_liga uuid)
returns text[]
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select coalesce((public.plan_de_liga(p_liga)).funciones, array[]::text[]);
$$;

create or replace function public.funcion_habilitada(p_liga uuid, p_funcion text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select public.es_admin_plataforma()
      or (p_funcion = any (public.funciones_liga(p_liga))
          and public.liga_puede_escribir(p_liga));
$$;

-- ---------------------------------------------------------------------
-- Límites
-- ---------------------------------------------------------------------
-- VOLATILE a propósito: en una carga masiva cada fila ve las anteriores del
-- mismo INSERT, así que el lote se rechaza completo si alguna no cabe.
create or replace function public.verificar_limite(p_liga uuid, p_recurso text)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  p public.planes;
  v_maximo integer;
  v_uso bigint;
begin
  p := public.plan_de_liga(p_liga);
  v_maximo := case p_recurso
    when 'equipos' then p.max_equipos
    when 'jugadores' then p.max_jugadores
    when 'administradores' then p.max_administradores
    when 'anotadores' then p.max_anotadores
    else null
  end;
  if v_maximo is null then
    return;  -- ilimitado
  end if;

  -- Dos altas simultáneas por el último cupo: la segunda espera y cuenta
  -- después de que la primera confirme.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_liga::text || ':' || p_recurso, 0));

  v_uso := case p_recurso
    when 'equipos' then (select count(*) from public.equipos where liga_id = p_liga and activo)
    when 'jugadores' then (select count(*) from public.jugadores where liga_id = p_liga and activo)
    when 'administradores' then (select count(*) from public.miembros_liga
                                 where liga_id = p_liga and activo and rol = 'Administrador')
    when 'anotadores' then (select count(*) from public.miembros_liga
                            where liga_id = p_liga and activo
                              and (rol = 'Planilla' or (rol = 'Consulta' and puede_planilla)))
  end;

  if v_uso < v_maximo then
    return;
  end if;

  if public.es_admin_plataforma() then
    insert into public.auditoria (actor_id, actor_correo, liga_id, accion, entidad, despues, origen)
    values (auth.uid(), auth.jwt() ->> 'email', p_liga, 'limite_excedido_por_plataforma',
            p_recurso, jsonb_build_object('uso', v_uso, 'maximo', v_maximo), 'trigger');
    return;
  end if;

  raise exception using
    errcode = 'P0001',
    message = pg_catalog.format('LIMITE_PLAN:%s:%s', p_recurso, v_maximo);
end;
$$;

-- Recurso que ocupa una fila de miembros_liga (null = no cuenta).
create or replace function public.recurso_de_miembro(p_rol text, p_puede_planilla boolean, p_activo boolean)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select case
    when not coalesce(p_activo, false) then null
    when p_rol = 'Administrador' then 'administradores'
    when p_rol = 'Planilla' or (p_rol = 'Consulta' and coalesce(p_puede_planilla, false)) then 'anotadores'
    else null
  end;
$$;

create or replace function public.limitar_por_plan()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_recurso text;
  v_recurso_anterior text;
begin
  if tg_table_name in ('equipos', 'jugadores') then
    if not new.activo then
      return new;
    end if;
    if tg_op = 'UPDATE' and old.activo and old.liga_id is not distinct from new.liga_id then
      return new;  -- ya contaba: editar no consume cupo
    end if;
    -- INSERT ... ON CONFLICT: los BEFORE INSERT corren antes de detectar el
    -- conflicto. Si la fila ya existe no es un alta (o fallará por clave
    -- única, o la convierte en UPDATE, que tiene su propia comprobación).
    if tg_op = 'INSERT' and new.slug is not null and exists (
         select 1 from public.equipos e
         where tg_table_name = 'equipos' and e.liga_id = new.liga_id and e.slug = new.slug
         union all
         select 1 from public.jugadores j
         where tg_table_name = 'jugadores' and j.liga_id = new.liga_id and j.slug = new.slug) then
      return new;
    end if;
    perform public.verificar_limite(new.liga_id, tg_table_name::text);
    return new;
  end if;

  -- miembros_liga
  v_recurso := public.recurso_de_miembro(new.rol, new.puede_planilla, new.activo);
  if v_recurso is null then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    v_recurso_anterior := public.recurso_de_miembro(old.rol, old.puede_planilla, old.activo);
    if v_recurso_anterior is not distinct from v_recurso
       and old.liga_id is not distinct from new.liga_id then
      return new;
    end if;
  elsif exists (select 1 from public.miembros_liga m
                where m.liga_id = new.liga_id and m.usuario_id = new.usuario_id) then
    return new;  -- ON CONFLICT sobre un miembro existente (ver arriba)
  end if;
  perform public.verificar_limite(new.liga_id, v_recurso);
  return new;
end;
$$;

drop trigger if exists zzz_limitar_por_plan on public.equipos;
create trigger zzz_limitar_por_plan
  before insert or update of activo, liga_id on public.equipos
  for each row execute function public.limitar_por_plan();

drop trigger if exists zzz_limitar_por_plan on public.jugadores;
create trigger zzz_limitar_por_plan
  before insert or update of activo, liga_id on public.jugadores
  for each row execute function public.limitar_por_plan();

drop trigger if exists zzz_limitar_por_plan on public.miembros_liga;
create trigger zzz_limitar_por_plan
  before insert or update of rol, puede_planilla, activo, liga_id on public.miembros_liga
  for each row execute function public.limitar_por_plan();

-- ---------------------------------------------------------------------
-- Almacenamiento
-- ---------------------------------------------------------------------
-- Se admite el archivo mientras el consumo actual esté por debajo del
-- máximo (el tamaño de cada archivo ya lo limitan los buckets, 011).
create or replace function public.cabe_archivo(p_bucket text, p_nombre text)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_liga uuid;
  v_maximo integer;
begin
  if p_bucket not in ('Equipos', 'Jugadores', 'jugadores', 'Ligas', 'libavime-disenos') then
    return true;
  end if;
  if public.es_admin_plataforma() then
    return true;
  end if;
  v_liga := coalesce(public.liga_de_archivo(p_nombre),
                     case when p_bucket <> 'Ligas' then '00000000-0000-0000-0000-00000000a001'::uuid end);
  if v_liga is null then
    return true;  -- lo decide liga_storage_insertar
  end if;
  v_maximo := (public.plan_de_liga(v_liga)).max_almacenamiento_mb;
  if v_maximo is null then
    return true;
  end if;
  return (public.consumo_liga(v_liga) ->> 'almacenamiento_mb')::numeric < v_maximo;
end;
$$;

drop policy if exists liga_storage_cupo on storage.objects;
create policy liga_storage_cupo on storage.objects as restrictive for insert
  with check (public.cabe_archivo(bucket_id, name));

-- ---------------------------------------------------------------------
-- Permisos (desde la 009 nada se concede por defecto)
-- ---------------------------------------------------------------------
revoke all on function public.liga_puede_escribir(uuid) from public, anon, authenticated;
revoke all on function public.funcion_habilitada(uuid, text) from public, anon, authenticated;
revoke all on function public.verificar_limite(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.recurso_de_miembro(text, boolean, boolean) from public, anon, authenticated;
revoke all on function public.limitar_por_plan() from public, anon, authenticated, service_role;
revoke all on function public.funciones_liga(uuid) from public;
revoke all on function public.cabe_archivo(text, text) from public, anon;

grant execute on function public.funciones_liga(uuid) to anon, authenticated, service_role;
grant execute on function public.cabe_archivo(text, text) to authenticated, service_role;
grant execute on function public.liga_puede_escribir(uuid) to service_role;
grant execute on function public.funcion_habilitada(uuid, text) to service_role;
grant execute on function public.consumo_liga(uuid) to service_role;
grant execute on function public.plan_de_liga(uuid) to service_role;
grant execute on function public.estado_suscripcion(uuid) to service_role;

commit;

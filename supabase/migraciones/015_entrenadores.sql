-- =====================================================================
-- Quinteto Pro · 015 · Entrenadores (Fase E de la especificación v1.2)
--
-- Requiere 011 a 014. Ensayo solo en PRUEBAS; en producción solo con
-- autorización expresa de EMMI.
--
-- Decisión 3: el entrenador (solo Liga Pro) está ligado a un equipo y solo
-- edita foto, número y posición de los jugadores de ese equipo. No crea ni
-- borra jugadores, no anota planillas y no toca otros equipos.
-- - miembros_liga: rol 'Entrenador' con equipo_id obligatorio (mismo liga).
-- - Límite "entrenadores" del plan (0 salvo Liga Pro, ilimitado).
-- - Política de UPDATE en jugadores + trigger de columnas.
-- - Fotos del entrenador en Jugadores/<liga_id>/equipos/<equipo_id>/...
-- - Si la liga baja de plan, la membresía se conserva pero no da permisos.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- Rol y equipo del miembro
-- ---------------------------------------------------------------------
alter table public.miembros_liga add column if not exists equipo_id bigint references public.equipos(id);
create index if not exists miembros_liga_equipo_idx on public.miembros_liga (equipo_id) where equipo_id is not null;

alter table public.miembros_liga drop constraint if exists miembros_liga_rol_check;
alter table public.miembros_liga add constraint miembros_liga_rol_check
  check (rol in ('Administrador', 'Planilla', 'Consulta', 'Entrenador'));
alter table public.miembros_liga drop constraint if exists miembros_liga_entrenador_check;
alter table public.miembros_liga add constraint miembros_liga_entrenador_check
  check ((rol = 'Entrenador') = (equipo_id is not null) and (rol <> 'Entrenador' or not puede_planilla));

-- El equipo del entrenador debe ser de la misma liga.
create or replace function public.validar_equipo_entrenador()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.equipo_id is not null and not exists (
       select 1 from public.equipos e where e.id = new.equipo_id and e.liga_id = new.liga_id) then
    raise exception using errcode = 'P0001', message = 'ENTRENADOR_EQUIPO_NO_VALIDO';
  end if;
  return new;
end;
$$;
drop trigger if exists validar_equipo_entrenador on public.miembros_liga;
create trigger validar_equipo_entrenador
  before insert or update of equipo_id, liga_id, rol on public.miembros_liga
  for each row execute function public.validar_equipo_entrenador();

-- ---------------------------------------------------------------------
-- ¿Quién es entrenador y de qué equipo?
-- ---------------------------------------------------------------------
-- Equipo del entrenador en esa liga, solo si el plan incluye entrenadores.
create or replace function public.equipo_de_entrenador(p_liga uuid)
returns bigint
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select m.equipo_id
  from public.miembros_liga m
  where m.liga_id = p_liga and m.usuario_id = auth.uid() and m.activo and m.rol = 'Entrenador'
    and 'entrenadores' = any (public.funciones_liga(p_liga))
  limit 1;
$$;

-- ¿Es la persona entrenadora del equipo con ese nombre? (jugadores.equipo
-- guarda el nombre del equipo, no su id).
create or replace function public.es_entrenador_de(p_liga uuid, p_equipo text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.equipos e
    where e.id = public.equipo_de_entrenador(p_liga) and e.liga_id = p_liga and e.nombre = p_equipo);
$$;

-- El rol que ve la interfaz. Un entrenador cuyo plan ya no incluye la
-- función queda como Consulta (solo lectura).
create or replace function public.mi_rol_en_liga(p_liga uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.es_admin_liga(p_liga) then 'Administrador'
    when public.equipo_de_entrenador(p_liga) is not null then 'Entrenador'
    when public.puede_planilla_liga(p_liga) then 'Planilla'
    when public.es_miembro_liga(p_liga) then 'Consulta'
    else null
  end;
$$;

-- ---------------------------------------------------------------------
-- Jugadores: el entrenador edita foto, número y posición de su equipo
-- ---------------------------------------------------------------------
drop policy if exists entrenador_actualizar on public.jugadores;
create policy entrenador_actualizar on public.jugadores
  for update to authenticated
  using (public.es_entrenador_de(liga_id, equipo))
  with check (public.es_entrenador_de(liga_id, equipo));

create or replace function public.limitar_columnas_entrenador()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  -- Servidor (sin usuario) y administradores pueden cambiar cualquier columna.
  if auth.uid() is null or public.es_admin_liga(old.liga_id) then
    return new;
  end if;
  if (pg_catalog.to_jsonb(new) - array['foto', 'numero', 'posicion'])
     is distinct from
     (pg_catalog.to_jsonb(old) - array['foto', 'numero', 'posicion']) then
    raise exception 'ENTRENADOR_SOLO_FOTO_NUMERO_POSICION: el entrenador solo puede cambiar foto, número y posición'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists limitar_columnas_entrenador on public.jugadores;
create trigger limitar_columnas_entrenador
  before update on public.jugadores
  for each row execute function public.limitar_columnas_entrenador();

-- ---------------------------------------------------------------------
-- Límite de entrenadores (013) y consumo (012)
-- ---------------------------------------------------------------------
create or replace function public.recurso_de_miembro(p_rol text, p_puede_planilla boolean, p_activo boolean)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select case
    when not coalesce(p_activo, false) then null
    when p_rol = 'Administrador' then 'administradores'
    when p_rol = 'Entrenador' then 'entrenadores'
    when p_rol = 'Planilla' or (p_rol = 'Consulta' and coalesce(p_puede_planilla, false)) then 'anotadores'
    else null
  end;
$$;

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
    when 'entrenadores' then p.max_entrenadores
    else null
  end;
  if v_maximo is null then
    return;  -- ilimitado
  end if;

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
    when 'entrenadores' then (select count(*) from public.miembros_liga
                              where liga_id = p_liga and activo and rol = 'Entrenador')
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

-- Los cambios de equipo_id no consumen cupo nuevo, pero el trigger de
-- límites debe correr también cuando cambia el rol a Entrenador (ya lo hace
-- con "update of rol").

create or replace function public.consumo_liga(p_liga uuid)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, public, storage
as $$
  select jsonb_build_object(
    'equipos', (select count(*) from public.equipos where liga_id = p_liga and activo),
    'jugadores', (select count(*) from public.jugadores where liga_id = p_liga and activo),
    'administradores', (select count(*) from public.miembros_liga
                        where liga_id = p_liga and activo and rol = 'Administrador'),
    'anotadores', (select count(*) from public.miembros_liga
                   where liga_id = p_liga and activo
                     and (rol = 'Planilla' or (rol = 'Consulta' and puede_planilla))),
    'entrenadores', (select count(*) from public.miembros_liga
                     where liga_id = p_liga and activo and rol = 'Entrenador'),
    'consulta', (select count(*) from public.miembros_liga
                 where liga_id = p_liga and activo and rol = 'Consulta' and not puede_planilla),
    'almacenamiento_mb', round(coalesce((
      select sum(coalesce((o.metadata->>'size')::bigint, 0))
      from storage.objects o
      where o.bucket_id in ('Equipos', 'Jugadores', 'jugadores', 'Ligas', 'libavime-disenos')
        and coalesce(public.liga_de_archivo(o.name),
                     case when o.bucket_id <> 'Ligas' then '00000000-0000-0000-0000-00000000a001'::uuid end) = p_liga
    ), 0) / 1048576.0, 1)
  );
$$;

-- ---------------------------------------------------------------------
-- Fotos: Jugadores/<liga_id>/equipos/<equipo_id>/<archivo>
-- ---------------------------------------------------------------------
create or replace function public.entrenador_puede_archivo(bucket text, nombre text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select bucket = 'Jugadores'
    and public.liga_de_archivo(nombre) is not null
    and pg_catalog.split_part(nombre, '/', 2) = 'equipos'
    and pg_catalog.split_part(nombre, '/', 3) = public.equipo_de_entrenador(public.liga_de_archivo(nombre))::text
    and pg_catalog.split_part(nombre, '/', 4) <> ''
    and public.liga_puede_escribir(public.liga_de_archivo(nombre));
$$;

create or replace function public.puede_administrar_archivo(bucket text, nombre text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select case
    when bucket not in ('Equipos', 'Jugadores', 'jugadores', 'libavime-disenos', 'Ligas') then true
    when public.liga_de_archivo(nombre) is not null
      then public.es_admin_liga_activa(public.liga_de_archivo(nombre))
        or public.entrenador_puede_archivo(bucket, nombre)
    when bucket = 'Ligas' then false
    else public.es_admin_liga_activa('00000000-0000-0000-0000-00000000a001'::uuid)
  end;
$$;

-- ---------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------
revoke all on function public.validar_equipo_entrenador() from public, anon, authenticated, service_role;
revoke all on function public.limitar_columnas_entrenador() from public, anon, authenticated, service_role;
revoke all on function public.equipo_de_entrenador(uuid) from public, anon;
revoke all on function public.es_entrenador_de(uuid, text) from public, anon;
revoke all on function public.entrenador_puede_archivo(text, text) from public, anon;
grant execute on function public.equipo_de_entrenador(uuid) to authenticated, service_role;
grant execute on function public.es_entrenador_de(uuid, text) to authenticated, service_role;
grant execute on function public.entrenador_puede_archivo(text, text) to authenticated;
revoke all on function public.recurso_de_miembro(text, boolean, boolean) from public, anon, authenticated;
revoke all on function public.verificar_limite(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.consumo_liga(uuid) from public, anon, authenticated;
grant execute on function public.consumo_liga(uuid) to service_role;

commit;

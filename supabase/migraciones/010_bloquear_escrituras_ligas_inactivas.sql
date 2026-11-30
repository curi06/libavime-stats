-- =====================================================================
-- Quinteto Pro · 010 · Bloquear escrituras en ligas no activas
--
-- Ensayo local y en PRUEBAS completado. No aplicar en producción sin una
-- autorización expresa posterior.
--
-- Las ligas pendientes y suspendidas conservan sus lecturas autorizadas,
-- pero se bloquean INSERT/UPDATE/DELETE de sus filas. El estado solo se
-- cambia desde el endpoint de administración de plataforma. Las guardias de
-- fila también cubren rutas internas que usan service_role. No bloquean un
-- TRUNCATE directo emitido por un rol privilegiado; la aplicación no lo usa.
-- Storage usa RLS y las rutas del servidor validan estado antes de escribir;
-- esta migración no crea triggers en storage.objects.
--
-- La aprobación de una solicitud inserta liga, primera temporada y
-- administrador, y actualiza la solicitud en una sola transacción SQL.
-- El correo de invitación de Supabase ocurre fuera de esa transacción.
-- =====================================================================

begin;

-- Ayudante para la RLS de Storage: una administradora de plataforma tampoco
-- puede escribir archivos en una liga pendiente o suspendida.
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
  ) and public.es_admin_liga(p_liga);
$$;
revoke all on function public.es_admin_liga_activa(uuid)
  from public, anon, authenticated, service_role;

-- Las policies restrictivas de Storage siguen aplicando a roles autenticados;
-- la administración de plataforma tampoco salta el estado de la liga.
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
    when bucket = 'Ligas' then false
    else public.es_admin_liga_activa('00000000-0000-0000-0000-00000000a001'::uuid)
  end;
$$;

-- Lee y bloquea la fila de liga hasta el final de la transacción para que una
-- suspensión se serialice con las escrituras ya iniciadas.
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
end;
$$;
revoke all on function public.validar_liga_activa_para_escritura(uuid)
  from public, anon, authenticated, service_role;

create or replace function public.bloquear_escritura_liga_inactiva()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_liga_anterior uuid;
  v_liga_nueva uuid;
begin
  -- Permite cascadas al eliminar una liga o una cuenta de Auth.
  if tg_op = 'DELETE' and pg_catalog.pg_trigger_depth() > 1 then
    return old;
  end if;

  if tg_op in ('UPDATE', 'DELETE') then
    v_liga_anterior := nullif(pg_catalog.to_jsonb(old)->>'liga_id', '')::uuid;
    perform public.validar_liga_activa_para_escritura(v_liga_anterior);
  end if;

  if tg_op in ('INSERT', 'UPDATE') then
    v_liga_nueva := nullif(pg_catalog.to_jsonb(new)->>'liga_id', '')::uuid;
    if tg_op = 'INSERT' or v_liga_nueva is distinct from v_liga_anterior then
      perform public.validar_liga_activa_para_escritura(v_liga_nueva);
    end if;
    return new;
  end if;

  return old;
end;
$$;
revoke all on function public.bloquear_escritura_liga_inactiva()
  from public, anon, authenticated, service_role;

-- El prefijo zz hace que esta guardia BEFORE corra después de normalizadores
-- existentes como estadistica_misma_liga, que pueden asignar NEW.liga_id.
do $$
declare
  v_tabla text;
begin
  foreach v_tabla in array array[
    'miembros_liga',
    'admin_temporadas',
    'equipos',
    'jugadores',
    'partidos',
    'estadisticas_partido',
    'libavime_disenos',
    'libavime_configuracion'
  ] loop
    execute pg_catalog.format(
      'drop trigger if exists zz_bloquear_escritura_liga_inactiva on public.%I',
      v_tabla
    );
    execute pg_catalog.format(
      'create trigger zz_bloquear_escritura_liga_inactiva before insert or update or delete on public.%I for each row execute function public.bloquear_escritura_liga_inactiva()',
      v_tabla
    );
  end loop;
end;
$$;

-- Las columnas de presentación/configuración solo se pueden editar mientras
-- la liga está activa. El cambio de estado de plataforma no toca estas
-- columnas y sigue disponible para activar/reactivar una liga.
create or replace function public.bloquear_edicion_liga_inactiva()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.validar_liga_activa_para_escritura(new.id);
  return new;
end;
$$;
revoke all on function public.bloquear_edicion_liga_inactiva()
  from public, anon, authenticated, service_role;

drop trigger if exists bloquear_edicion_liga_inactiva on public.ligas;
create trigger bloquear_edicion_liga_inactiva
before update of nombre, nombre_corto, descripcion, ciudad, logo_url, banner_url,
  color_primario, color_secundario, configuracion
on public.ligas
for each row execute function public.bloquear_edicion_liga_inactiva();

-- Único punto de escritura para aprobar una solicitud. SECURITY DEFINER se
-- limita a service_role; se califican los objetos y se fija search_path.
create or replace function public.aprobar_solicitud_liga(
  p_solicitud_id uuid,
  p_slug text,
  p_usuario_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_solicitud public.solicitudes_liga%rowtype;
  v_liga_id uuid;
  v_anio integer := extract(year from pg_catalog.transaction_timestamp())::integer;
begin
  if p_usuario_id is null then
    raise exception using errcode = '22023', message = 'usuario_administrador_requerido';
  end if;
  if p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     or pg_catalog.length(p_slug) < 3 or pg_catalog.length(p_slug) > 40 then
    raise exception using errcode = '22023', message = 'slug_no_valido';
  end if;

  select s.* into v_solicitud
  from public.solicitudes_liga as s
  where s.id = p_solicitud_id
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'solicitud_no_existe';
  end if;
  if v_solicitud.estado <> 'pendiente' then
    raise exception using errcode = 'P0001', message = 'solicitud_ya_revisada';
  end if;

  insert into public.ligas (
    slug, nombre, ciudad, estado, aprobada_en, configuracion
  ) values (
    p_slug,
    v_solicitud.nombre_liga,
    v_solicitud.ciudad,
    'activa',
    pg_catalog.transaction_timestamp(),
    pg_catalog.jsonb_build_object('temporada', v_anio::text)
  )
  returning id into v_liga_id;

  insert into public.admin_temporadas (liga_id, nombre, activa)
  values (v_liga_id, pg_catalog.format('Temporada %s', v_anio), true);

  insert into public.miembros_liga (
    liga_id, usuario_id, rol, puede_planilla, activo, nombre, correo
  ) values (
    v_liga_id,
    p_usuario_id,
    'Administrador',
    true,
    true,
    v_solicitud.contacto_nombre,
    pg_catalog.lower(v_solicitud.contacto_correo)
  );

  update public.solicitudes_liga
  set estado = 'aprobada', liga_id = v_liga_id, revisada_en = pg_catalog.transaction_timestamp()
  where id = v_solicitud.id and estado = 'pendiente';
  if not found then
    raise exception using errcode = 'P0001', message = 'solicitud_ya_revisada';
  end if;

  return pg_catalog.jsonb_build_object('id', v_liga_id, 'slug', p_slug);
end;
$$;
revoke all on function public.aprobar_solicitud_liga(uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function public.aprobar_solicitud_liga(uuid, text, uuid)
  to service_role;

commit;

-- =====================================================================
-- Quinteto Pro · 011 · Endurecimiento (fase A de la especificación v1.2)
--
-- En la especificación figura como "007_endurecimiento"; ese número ya lo
-- usan migraciones aplicadas, por eso es la 011. La parte de suspensión ya
-- la cubre la 010 y el correo dejó de ser público en el código.
--
--   1. Miembros solo desde el servidor (Decisión de la fase A): el panel
--      ya gestiona miembros por /api/ligas/miembros con la llave de servicio;
--      se retiran las políticas de escritura directa del navegador.
--   2. Anotador limitado a marcador y estado (Decisión 11): trigger en
--      partidos, porque la RLS no restringe columnas.
--   3. Una sola temporada activa por liga (Decisión 4): índice único parcial
--      y RPC transaccional activar_temporada.
--   4. Límites de tamaño y tipo en los buckets de imágenes.
--
-- No toca datos. Ensayo en PRUEBAS autorizado por EMMI el 2026-12-07.
-- No aplicar en producción sin una autorización expresa posterior.
-- Reversión: supabase/migraciones/011_endurecimiento_revertir.sql
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Miembros: sin escritura directa desde el navegador
-- ---------------------------------------------------------------------
drop policy if exists miembros_insertar on public.miembros_liga;
drop policy if exists miembros_actualizar on public.miembros_liga;
drop policy if exists miembros_borrar on public.miembros_liga;
-- La lectura (miembros_lectura) no cambia.

-- ---------------------------------------------------------------------
-- 2. Anotador: solo marcador y estado
-- ---------------------------------------------------------------------
create or replace function public.limitar_columnas_anotador()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  -- Rutas del servidor (llave de servicio, sin usuario) y administradores
  -- de la liga o de la plataforma pueden cambiar cualquier columna.
  if auth.uid() is null or public.es_admin_liga(old.liga_id) then
    return new;
  end if;

  if (pg_catalog.to_jsonb(new) - array['puntos_local', 'puntos_visitante', 'estado'])
     is distinct from
     (pg_catalog.to_jsonb(old) - array['puntos_local', 'puntos_visitante', 'estado']) then
    raise exception 'ANOTADOR_SOLO_MARCADOR: el anotador solo puede cambiar el marcador y el estado del partido'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.limitar_columnas_anotador() from public, anon, authenticated;

drop trigger if exists limitar_columnas_anotador on public.partidos;
create trigger limitar_columnas_anotador
  before update on public.partidos
  for each row execute function public.limitar_columnas_anotador();

-- ---------------------------------------------------------------------
-- 3. Una sola temporada activa por liga
-- ---------------------------------------------------------------------
do $$
begin
  if exists (
    select 1 from public.admin_temporadas
    where activa
    group by liga_id
    having count(*) > 1
  ) then
    raise exception 'Hay ligas con más de una temporada activa: corregir los datos (con autorización) antes de aplicar la 011';
  end if;
end
$$;

create unique index if not exists admin_temporadas_una_activa_por_liga
  on public.admin_temporadas (liga_id)
  where activa;

-- Activa una temporada y desactiva las demás de su liga en una sola
-- transacción. Solo administradores de esa liga (o de la plataforma).
create or replace function public.activar_temporada(p_temporada bigint)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_liga uuid;
begin
  select liga_id into v_liga
  from public.admin_temporadas
  where id = p_temporada
  for update;

  if v_liga is null then
    raise exception 'Temporada no encontrada' using errcode = 'P0002';
  end if;

  if not public.es_admin_liga(v_liga) then
    raise exception 'Solo los administradores de la liga pueden activar temporadas'
      using errcode = '42501';
  end if;

  -- Serializa dos activaciones simultáneas en la misma liga.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('activar_temporada:' || v_liga::text));

  update public.admin_temporadas
     set activa = false
   where liga_id = v_liga and activa and id <> p_temporada;

  update public.admin_temporadas
     set activa = true
   where id = p_temporada;
end;
$$;
revoke all on function public.activar_temporada(bigint) from public, anon;
grant execute on function public.activar_temporada(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Límites de los buckets (no afectan a los archivos ya subidos)
-- ---------------------------------------------------------------------
update storage.buckets
   set file_size_limit = 5242880,  -- 5 MB
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
 where id in ('Equipos', 'Jugadores', 'jugadores', 'Ligas');

-- Los diseños de Instagram los sube /api/disenos como JPEG de hasta 10 MB.
update storage.buckets
   set file_size_limit = 10485760, -- 10 MB
       allowed_mime_types = array['image/jpeg']
 where id = 'libavime-disenos';

commit;

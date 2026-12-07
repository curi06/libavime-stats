-- =====================================================================
-- Quinteto Pro · Reversión de la 011 (endurecimiento)
-- Deja políticas, funciones y buckets como estaban antes de la 011.
-- No toca datos.
-- =====================================================================

begin;

-- 1. Miembros: políticas de escritura del navegador (como en la 002)
drop policy if exists miembros_insertar on public.miembros_liga;
drop policy if exists miembros_actualizar on public.miembros_liga;
drop policy if exists miembros_borrar on public.miembros_liga;
create policy miembros_insertar on public.miembros_liga
  for insert to authenticated with check (public.es_admin_liga(liga_id));
create policy miembros_actualizar on public.miembros_liga
  for update to authenticated using (public.es_admin_liga(liga_id)) with check (public.es_admin_liga(liga_id));
create policy miembros_borrar on public.miembros_liga
  for delete to authenticated using (public.es_admin_liga(liga_id));

-- 2. Anotador
drop trigger if exists limitar_columnas_anotador on public.partidos;
drop function if exists public.limitar_columnas_anotador();

-- 3. Temporada activa única
drop function if exists public.activar_temporada(bigint);
drop index if exists public.admin_temporadas_una_activa_por_liga;

-- 4. Buckets sin límites
update storage.buckets
   set file_size_limit = null,
       allowed_mime_types = null
 where id in ('Equipos', 'Jugadores', 'jugadores', 'Ligas', 'libavime-disenos');

commit;

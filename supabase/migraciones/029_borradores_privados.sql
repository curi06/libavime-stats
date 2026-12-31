-- =====================================================================
-- Quinteto Pro · 029 · Borradores de diseños en un contenedor privado
--
-- Hasta ahora los borradores de Instagram se guardaban en el mismo
-- contenedor público que los diseños publicados: quien tuviera el enlace los
-- abría antes de publicarse. Desde la 029:
--   · un borrador vive en "disenos-borradores" (privado) y el panel lo muestra
--     con un enlace firmado que caduca;
--   · al publicarlo, el servidor mueve el archivo a "libavime-disenos".
-- La ruta del archivo (<liga_id>/<uuid>.jpg) es la misma en ambos.
--
-- También deja escrito el paso 4b (ya aplicado en producción): nadie puede
-- listar los contenedores de diseños desde el navegador.
--
-- No mueve ni borra archivos: los borradores que ya existan los pasa al
-- contenedor privado /api/borradores cuando la administración abre la galería.
-- Se puede repetir. ORDEN: primero esta migración, después el código.
-- El código anterior sigue funcionando con la migración aplicada.
-- Reversión: 029_borradores_privados_revertir.sql
-- =====================================================================

begin;
set local lock_timeout = '5s';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('disenos-borradores', 'disenos-borradores', false, 10485760, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Restrictivas, como en "comprobantes": el navegador no lista, lee, sube ni
-- borra borradores. Solo el servidor (llave de servicio).
drop policy if exists borradores_sin_lectura on storage.objects;
create policy borradores_sin_lectura on storage.objects as restrictive for select
  using (bucket_id <> 'disenos-borradores');
drop policy if exists borradores_sin_insertar on storage.objects;
create policy borradores_sin_insertar on storage.objects as restrictive for insert
  with check (bucket_id <> 'disenos-borradores');
drop policy if exists borradores_sin_actualizar on storage.objects;
create policy borradores_sin_actualizar on storage.objects as restrictive for update
  using (bucket_id <> 'disenos-borradores') with check (bucket_id <> 'disenos-borradores');
drop policy if exists borradores_sin_borrar on storage.objects;
create policy borradores_sin_borrar on storage.objects as restrictive for delete
  using (bucket_id <> 'disenos-borradores');

-- Paso 4b: sin listado público de los diseños.
drop policy if exists "Lectura publica de diseños LIBAVIME" on storage.objects;
drop policy if exists liga_storage_lectura on storage.objects;
create policy liga_storage_lectura on storage.objects for select
  using (bucket_id in ('Equipos', 'Jugadores', 'Ligas'));

-- Los borradores siguen contando en el almacenamiento del plan. Se cambia solo
-- la lista de contenedores de la función que esté instalada.
do $$
declare
  v_def text := pg_get_functiondef('public.consumo_liga(uuid)'::regprocedure);
begin
  if position('''disenos-borradores''' in v_def) > 0 then
    return;
  end if;
  if position('''libavime-disenos'')' in v_def) = 0 then
    raise exception '029: consumo_liga() no es la esperada; no se cambia nada';
  end if;
  execute replace(v_def, '''libavime-disenos'')', '''libavime-disenos'', ''disenos-borradores'')');
end $$;

commit;

-- Resultado: contenedor privado = true, listado público = 0.
select
  (select not public from storage.buckets where id = 'disenos-borradores') as contenedor_privado,
  (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects'
     and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL')
     and coalesce(qual, '') ~ '(libavime-disenos|disenos-borradores)') as listado_publico,
  (select count(*) from public.libavime_disenos where not publicado) as borradores;

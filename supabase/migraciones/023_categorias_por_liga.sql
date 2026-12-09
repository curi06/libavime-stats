-- =====================================================================
-- Quinteto Pro · 023 · Categorías de tesorería únicas por liga
--
-- Requiere 021. La restricción heredada de la tesorería de LIBAVIME exige
-- que (nombre, tipo) sea único en TODA la base: si LIBAVIME tiene la
-- categoría "Inscripción" de ingreso, ninguna otra liga puede crearla (y el
-- error revela que existe en otra liga). Pasa a ser única dentro de cada
-- liga. No borra ni cambia datos: hoy todas las categorías son de LIBAVIME
-- y ya cumplen la regla nueva.
-- =====================================================================

begin;

alter table public.admin_categorias drop constraint if exists admin_categorias_nombre_tipo_unique;
drop index if exists public.admin_categorias_nombre_tipo_unique;

alter table public.admin_categorias
  add constraint admin_categorias_liga_nombre_tipo_unique unique (liga_id, nombre, tipo);

commit;

select jsonb_build_object(
  'unicas', (select jsonb_agg(pg_get_constraintdef(oid)) from pg_constraint
             where conrelid = 'public.admin_categorias'::regclass and contype = 'u')
) as v;

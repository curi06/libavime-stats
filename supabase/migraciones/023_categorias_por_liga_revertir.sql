-- Revierte la 023. Falla si dos ligas ya tienen una categoría con el mismo
-- nombre y tipo (habría que renombrar una antes).
begin;
alter table public.admin_categorias drop constraint if exists admin_categorias_liga_nombre_tipo_unique;
alter table public.admin_categorias
  add constraint admin_categorias_nombre_tipo_unique unique (nombre, tipo);
commit;

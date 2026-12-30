-- =====================================================================
-- 5Pro Sport · Diagnóstico (SOLO LECTURA): ¿dónde queda el nombre antiguo
-- en los datos?
--
-- Busca «Quinteto Pro», «QuintetoPro», «quintetopro», «Quinteto Liga» y
-- «Quinteto Básico» en todas las columnas de texto de las tablas del
-- esquema public (incluye lo escrito a mano en el panel: instrucciones de
-- pago, avisos, descripciones…). No cambia nada.
-- No cuenta «quinteto» a secas (término de baloncesto: «mejor quinteto»).
-- Pegar en Supabase → SQL Editor. Devuelve tabla, columna y nº de filas.
-- =====================================================================

with columnas as (
  select c.table_name, c.column_name
  from information_schema.columns c
  join information_schema.tables t
    on t.table_schema = c.table_schema and t.table_name = c.table_name
  where c.table_schema = 'public'
    and t.table_type = 'BASE TABLE'
    and c.data_type in ('text', 'character varying', 'character', 'jsonb', 'json', 'ARRAY')
),
conteos as (
  select table_name, column_name,
    (xpath('/row/n/text()', query_to_xml(format(
      'select count(*) as n from public.%I where %I::text ~* %L',
      table_name, column_name, 'quinteto[ _-]?(pro|liga|b[aá]sico)|quintetopro'
    ), false, true, '')))[1]::text::int as filas
  from columnas
)
select table_name as tabla, column_name as columna, filas
from conteos
where filas > 0
order by tabla, columna;

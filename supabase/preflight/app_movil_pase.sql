-- Quinteto Pro · comprobación previa al pase de 024 (nombres reservados) y
-- 025 (notificaciones de la app). SOLO LECTURA; sin datos personales.
select jsonb_build_object(
  -- 024: ninguna liga puede usar ya un nombre que pasará a estar reservado
  'ligas_con_nombre_nuevo_reservado', (select coalesce(jsonb_agg(slug), '[]'::jsonb) from public.ligas where slug in (
     'www','app','mail','correo','smtp','cdn','assets','blog','help','soporte','support','status','dashboard','panel',
     'sitemap','robots','icons','logos','backgrounds','vercel','test','pruebas','staging','dev','avisos','reset-password')),
  'restriccion_slug_actual', (select pg_get_constraintdef(oid) like '%avisos%' from pg_constraint where conname = 'ligas_slug_reservado'),
  -- 025: aún no aplicada y requisitos presentes
  'tablas_025', (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relname in ('dispositivos_app', 'avisos_app')),
  'partidos_tiene_liga_id', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'partidos' and column_name = 'liga_id'),
  'estadisticas_tiene_liga_id', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'estadisticas_partido' and column_name = 'liga_id'),
  'actividades_liga', to_regclass('public.actividades_liga') is not null,
  'funciones_requeridas', (select jsonb_agg(proname order by proname) from pg_proc where pronamespace = 'public'::regnamespace
     and proname in ('hoy_rd', 'liga_puede_escribir', 'es_admin_liga')),
  'formato_fechas_partidos', (select coalesce(jsonb_agg(distinct length(fecha)), '[]'::jsonb) from public.partidos),
  'disparadores_existentes_partidos', (select coalesce(jsonb_agg(tgname order by tgname), '[]'::jsonb) from pg_trigger
     where tgrelid = 'public.partidos'::regclass and not tgisinternal),
  'ligas', (select count(*) from public.ligas)
) as v;

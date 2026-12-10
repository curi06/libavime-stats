-- =====================================================================
-- Quinteto Pro · 024 · Nombres reservados para los subdominios
--
-- Cada liga se servirá en <slug>.quintetopro.com (decisión de EMMI,
-- 2026-12-09). Además de las rutas de la 005, ninguna liga puede llamarse
-- como un subdominio técnico o de la plataforma (www, mail, app…).
-- Debe coincidir con SLUGS_RESERVADOS de lib/dominio.ts.
-- No cambia datos: si alguna liga existente usara un nombre nuevo
-- reservado, la migración falla y no aplica nada (se comprueba antes).
-- =====================================================================

begin;

alter table public.ligas drop constraint if exists ligas_slug_reservado;
alter table public.ligas add constraint ligas_slug_reservado check (
  slug not in (
    -- 005 (rutas de la plataforma y de la liga)
    'admin', 'api', 'login', 'logout', 'registro', 'plataforma', 'ligas',
    'bienvenida', 'cuenta', 'quinteto', 'quinteto-pro',
    'planilla', 'calendario', 'clasificacion', 'equipos', 'estadisticas',
    'jugadores', 'mvp', 'partidos', 'resultados', 'galeria', 'ayuda',
    'precios', 'contacto', 'terminos', 'privacidad', 'static', 'public',
    -- 024 (subdominios)
    'www', 'app', 'mail', 'correo', 'smtp', 'cdn', 'assets', 'blog', 'help',
    'soporte', 'support', 'status', 'dashboard', 'panel', 'sitemap', 'robots',
    'icons', 'logos', 'backgrounds', 'vercel', 'test', 'pruebas', 'staging',
    'dev', 'avisos', 'reset-password'
  )
);

commit;

select jsonb_build_object(
  'restriccion', (select pg_get_constraintdef(oid) like '%avisos%' from pg_constraint where conname = 'ligas_slug_reservado'),
  'ligas', (select count(*) from public.ligas)
) as v;

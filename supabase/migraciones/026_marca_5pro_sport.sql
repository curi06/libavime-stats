-- =====================================================================
-- 5Pro Sport · 026 · Nombre oficial en los datos (decisión de EMMI,
-- 2026-12-30)
--
-- 1. Planes: «Free Trial», «Quinteto Básico», «Quinteto Liga» y «Quinteto
--    Liga Pro» pasan a «Prueba gratis», «Básico», «Liga» y «Liga Pro».
--    Solo cambia el nombre visible: códigos, precios y límites no se tocan.
-- 2. Avisos de la app: si una liga no tiene nombre, el aviso dice
--    «5Pro Sport» (antes «Quinteto Pro»). Se cambia la función que da el
--    nombre, así los disparadores de la 025 nunca llegan a su respaldo.
-- 3. Nombres reservados: se añaden «conoce» (presentación, antes
--    /quinteto), «icono» y «opengraph-image» para coincidir con
--    SLUGS_RESERVADOS de lib/dominio.ts. Si una liga existente usara uno,
--    la migración falla y no aplica nada.
-- Revertir: 026_marca_5pro_sport_revertir.sql
-- =====================================================================

begin;

-- 1. Planes
update public.planes set nombre = case codigo
    when 'free_trial' then 'Prueba gratis'
    when 'basico'     then 'Básico'
    when 'liga'       then 'Liga'
    when 'liga_pro'   then 'Liga Pro'
  end
where codigo in ('free_trial', 'basico', 'liga', 'liga_pro');

-- 2. Nombre de la liga para los avisos (mismos permisos que en la 025)
create or replace function public.nombre_liga_aviso(p_liga uuid)
returns text
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select coalesce(
    (select coalesce(nullif(btrim(nombre_corto), ''), nombre) from public.ligas where id = p_liga),
    '5Pro Sport'
  );
$$;
revoke all on function public.nombre_liga_aviso(uuid) from public, anon, authenticated;

-- 3. Nombres reservados (lista de la 024 + los nuevos)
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
    'dev', 'avisos', 'reset-password',
    -- 026 (presentación y recursos que sirve el proxy)
    'conoce', 'icono', 'opengraph-image'
  )
);

commit;

-- Comprobación: nombres de los planes, respaldo de los avisos y restricción.
select jsonb_build_object(
  'planes', (select jsonb_object_agg(codigo, nombre order by orden) from public.planes),
  'aviso_sin_liga', public.nombre_liga_aviso('00000000-0000-0000-0000-000000000000'),
  'reserva_conoce', (select pg_get_constraintdef(oid) like '%conoce%' from pg_constraint where conname = 'ligas_slug_reservado')
) as v;

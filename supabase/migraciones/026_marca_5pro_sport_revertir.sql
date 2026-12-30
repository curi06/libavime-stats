-- =====================================================================
-- 5Pro Sport · 026 · Revertir: vuelven los nombres de la 012, la función
-- de avisos de la 025 y la lista de nombres reservados de la 024.
-- =====================================================================

begin;

update public.planes set nombre = case codigo
    when 'free_trial' then 'Free Trial'
    when 'basico'     then 'Quinteto Básico'
    when 'liga'       then 'Quinteto Liga'
    when 'liga_pro'   then 'Quinteto Liga Pro'
  end
where codigo in ('free_trial', 'basico', 'liga', 'liga_pro');

create or replace function public.nombre_liga_aviso(p_liga uuid)
returns text
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select coalesce(nullif(btrim(nombre_corto), ''), nombre) from public.ligas where id = p_liga;
$$;
revoke all on function public.nombre_liga_aviso(uuid) from public, anon, authenticated;

alter table public.ligas drop constraint if exists ligas_slug_reservado;
alter table public.ligas add constraint ligas_slug_reservado check (
  slug not in (
    'admin', 'api', 'login', 'logout', 'registro', 'plataforma', 'ligas',
    'bienvenida', 'cuenta', 'quinteto', 'quinteto-pro',
    'planilla', 'calendario', 'clasificacion', 'equipos', 'estadisticas',
    'jugadores', 'mvp', 'partidos', 'resultados', 'galeria', 'ayuda',
    'precios', 'contacto', 'terminos', 'privacidad', 'static', 'public',
    'www', 'app', 'mail', 'correo', 'smtp', 'cdn', 'assets', 'blog', 'help',
    'soporte', 'support', 'status', 'dashboard', 'panel', 'sitemap', 'robots',
    'icons', 'logos', 'backgrounds', 'vercel', 'test', 'pruebas', 'staging',
    'dev', 'avisos', 'reset-password'
  )
);

commit;

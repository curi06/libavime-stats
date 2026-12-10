-- Revierte la 024: vuelve a la lista de la 005.
begin;
alter table public.ligas drop constraint if exists ligas_slug_reservado;
alter table public.ligas add constraint ligas_slug_reservado check (
  slug not in (
    'admin', 'api', 'login', 'logout', 'registro', 'plataforma', 'ligas',
    'bienvenida', 'cuenta', 'quinteto', 'quinteto-pro',
    'planilla', 'calendario', 'clasificacion', 'equipos', 'estadisticas',
    'jugadores', 'mvp', 'partidos', 'resultados', 'galeria', 'ayuda',
    'precios', 'contacto', 'terminos', 'privacidad', 'static', 'public'
  )
);
commit;

-- =====================================================================
-- Reversión de la 028. NO APLICAR sin autorización expresa de EMMI.
--
-- 1. ANTES, volver el código a la versión anterior: la nueva lee la columna.
-- 2. Se PIERDE el equipo histórico guardado: si ya hubo traspasos, no se puede
--    volver a deducir. Hacer una copia de seguridad antes.
-- =====================================================================

begin;
set local lock_timeout = '5s';

drop trigger if exists partido_revisa_equipos on public.partidos;
drop function if exists public.partido_revisa_equipos();

-- Definición de la 006.
create or replace function public.estadistica_misma_liga()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  liga_partido uuid;
  temporada_partido bigint;
  liga_jugador uuid;
begin
  select liga_id, temporada_id into liga_partido, temporada_partido
  from public.partidos where id = new.partido_id;
  select liga_id into liga_jugador from public.jugadores where id = new.jugador_id;
  if liga_partido is null or liga_jugador is null or liga_partido <> liga_jugador then
    raise exception 'El jugador y el partido deben pertenecer a la misma liga';
  end if;
  new.liga_id := liga_partido;
  new.temporada_id := temporada_partido;
  return new;
end $$;

drop trigger if exists estadistica_misma_liga on public.estadisticas_partido;
create trigger estadistica_misma_liga
  before insert or update of partido_id, jugador_id, liga_id, temporada_id on public.estadisticas_partido
  for each row execute function public.estadistica_misma_liga();

alter table public.estadisticas_partido drop column if exists equipo;

commit;

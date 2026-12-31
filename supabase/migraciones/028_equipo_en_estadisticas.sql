-- =====================================================================
-- Quinteto Pro · 028 · Equipo de cada estadística (traspasos)
--
-- NO APLICAR sin autorización expresa de EMMI y sin copia de seguridad
-- reciente comprobada (supabase/respaldo/LEEME.md).
--
-- Problema: estadisticas_partido no guardaba con qué equipo jugó cada
-- jugador; se deducía de jugadores.equipo (el actual). Tras un traspaso,
-- sus partidos anteriores se atribuían mal.
--
-- Qué hace:
--   * Añade estadisticas_partido.equipo (texto, admite null).
--   * Rellena las filas existentes con el equipo actual del jugador, SOLO si
--     es uno de los dos equipos del partido. Si no lo es, queda en null
--     (dato desconocido) y se cuenta en el resultado final.
--   * Desde ahora lo rellena la base al insertar. Un traspaso no lo cambia.
--   * Si se corrigen los equipos de un partido, revisa sus estadísticas.
-- No borra ni cambia puntos, marcadores, permisos ni políticas. Idempotente.
--
-- Límite: si un jugador ya fue traspasado entre los DOS equipos de un mismo
-- partido, el relleno no puede saberlo. Esos casos se corrigen a mano.
--
-- Orden: primero esta migración, después el código (el código lee la columna).
-- El código anterior sigue funcionando con la migración aplicada.
-- Reversión: 028_equipo_en_estadisticas_revertir.sql (antes, volver el código).
-- =====================================================================

begin;
set local lock_timeout = '5s';

-- Guardia: si la función actual no es la de la 006 (o la de esta 028), se
-- detiene sin cambiar nada.
do $$
declare v_cuerpo text;
begin
  select btrim(regexp_replace(prosrc, '\s+', ' ', 'g')) into v_cuerpo
  from pg_proc where oid = to_regprocedure('public.estadistica_misma_liga()');
  if v_cuerpo is null
     or (md5(v_cuerpo) <> 'e2aaa3a0202c249fe801551b01e16fad' and position('new.equipo := elegido' in v_cuerpo) = 0) then
    raise exception '028: estadistica_misma_liga() no es la esperada; no se cambia nada';
  end if;
end $$;

alter table public.estadisticas_partido add column if not exists equipo text;
comment on column public.estadisticas_partido.equipo is
  'Equipo con el que el jugador jugó este partido (null = desconocido). No cambia con un traspaso.';

-- Amplía el trigger de 002/006: liga y temporada igual que antes, más equipo.
create or replace function public.estadistica_misma_liga()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  p record;
  j record;
  candidato text;
  elegido text;
begin
  select liga_id, temporada_id, equipo_local, equipo_visitante into p
  from public.partidos where id = new.partido_id;
  select liga_id, equipo into j from public.jugadores where id = new.jugador_id;
  if p.liga_id is null or j.liga_id is null or p.liga_id <> j.liga_id then
    raise exception 'El jugador y el partido deben pertenecer a la misma liga';
  end if;
  new.liga_id := p.liga_id;
  new.temporada_id := p.temporada_id;

  -- Orden: el que se indicó, el que ya tenía, el actual del jugador. Vale el
  -- primero que sea uno de los dos equipos del partido.
  foreach candidato in array array[
    new.equipo,
    case when tg_op = 'UPDATE' and new.partido_id = old.partido_id and new.jugador_id = old.jugador_id
      then old.equipo end,
    j.equipo
  ] loop
    elegido := case lower(btrim(candidato))
      when lower(btrim(p.equipo_local)) then p.equipo_local
      when lower(btrim(p.equipo_visitante)) then p.equipo_visitante
    end;
    exit when elegido is not null;
  end loop;
  new.equipo := elegido;
  return new;
end $$;

-- Relleno de las filas existentes. Los triggers se pausan solo dentro de esta
-- transacción (la tabla está bloqueada): la guardia de la 010 impediría
-- rellenar las ligas pendientes o suspendidas.
alter table public.estadisticas_partido disable trigger user;
update public.estadisticas_partido e
set equipo = case lower(btrim(j.equipo))
    when lower(btrim(p.equipo_local)) then p.equipo_local
    when lower(btrim(p.equipo_visitante)) then p.equipo_visitante
  end
from public.partidos p, public.jugadores j
where p.id = e.partido_id and j.id = e.jugador_id and e.equipo is null
  and lower(btrim(j.equipo)) in (lower(btrim(p.equipo_local)), lower(btrim(p.equipo_visitante)));
alter table public.estadisticas_partido enable trigger user;

drop trigger if exists estadistica_misma_liga on public.estadisticas_partido;
create trigger estadistica_misma_liga
  before insert or update of partido_id, jugador_id, liga_id, temporada_id, equipo on public.estadisticas_partido
  for each row execute function public.estadistica_misma_liga();

-- Si se corrigen los equipos de un partido, sus estadísticas se revisan: las
-- que siguen siendo de uno de los dos equipos no cambian.
create or replace function public.partido_revisa_equipos()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.estadisticas_partido set equipo = equipo where partido_id = new.id;
  return null;
end $$;
revoke all on function public.partido_revisa_equipos() from public, anon, authenticated;

drop trigger if exists partido_revisa_equipos on public.partidos;
create trigger partido_revisa_equipos
  after update of equipo_local, equipo_visitante on public.partidos
  for each row
  when (old.equipo_local is distinct from new.equipo_local or old.equipo_visitante is distinct from new.equipo_visitante)
  execute function public.partido_revisa_equipos();

-- La API ve la columna nueva sin esperar.
notify pgrst, 'reload schema';

commit;

-- Resultado: sin_equipo debería ser 0; si no, son filas a revisar a mano.
select count(*) as estadisticas,
       count(equipo) as con_equipo,
       count(*) - count(equipo) as sin_equipo
from public.estadisticas_partido;

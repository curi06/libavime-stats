-- SOLO PRUEBAS: liga-nueva con 4 equipos (colores variados), 20 jugadores,
-- 4 partidos de serie regular, 2 de finales jugados (1-1) y 1 pendiente.
do $$
declare lid uuid := 'b8a16023-67d2-4b98-a1a6-e4eeeea8c4d9'; t int := 4; eq text; i int; pid int;
begin
  delete from estadisticas_partido where liga_id = lid;
  delete from partidos where liga_id = lid;
  delete from jugadores where liga_id = lid;
  delete from equipos where liga_id = lid;
  insert into equipos (liga_id, nombre, slug, color, color_principal) values
    (lid, 'Halcones',  'halcones',  '#1d4ed8', '#1d4ed8'),
    (lid, 'Tiburones', 'tiburones', null, 'Verde'),          -- nombre de color escrito a mano
    (lid, 'Pumas',     'pumas',     '#facc15', '#facc15'),    -- color claro
    (lid, 'Toros',     'toros',     null, null);              -- sin color
  foreach eq in array array['Halcones','Tiburones','Pumas','Toros'] loop
    for i in 1..5 loop
      insert into jugadores (liga_id, nombre, slug, numero, posicion, equipo)
      values (lid, eq || ' Jugador ' || i, lower(eq) || '-jugador-' || i, i * 3, case when i = 1 then 'Base' else 'Alero' end, eq);
    end loop;
  end loop;
  insert into partidos (liga_id, temporada_id, fase, fecha, hora, cancha, equipo_local, equipo_visitante, estado) values
    (lid, t, 'serie_regular', '2026-11-01', '6:00 PM', 'Polideportivo Central', 'Halcones', 'Tiburones', 'Finalizado'),
    (lid, t, 'serie_regular', '2026-11-01', '8:00 PM', 'Polideportivo Central', 'Pumas', 'Toros', 'Finalizado'),
    (lid, t, 'serie_regular', '2026-11-08', '6:00 PM', 'Club Los Prados', 'Halcones', 'Pumas', 'Finalizado'),
    (lid, t, 'serie_regular', '2026-11-08', '8:00 PM', 'Club Los Prados', 'Tiburones', 'Toros', 'Finalizado'),
    (lid, t, 'finales', '2026-11-15', '6:00 PM', 'Polideportivo Central', 'Halcones', 'Pumas', 'Finalizado'),
    (lid, t, 'finales', '2026-11-22', '6:00 PM', 'Polideportivo Central', 'Pumas', 'Halcones', 'Finalizado'),
    (lid, t, 'finales', '2026-12-05', '6:00 PM', 'Polideportivo Central', 'Halcones', 'Pumas', 'Programado');
  for pid in select id from partidos where liga_id = lid and estado = 'Finalizado' loop
    insert into estadisticas_partido (partido_id, jugador_id, puntos, rebotes, asistencias, faltas, tiros_encestados, tiros_fallados, estado)
    select pid, j.id, ((j.id * 7 + pid * 3) % 17), ((j.id + pid) % 9), ((j.id * 5 + pid) % 6), ((j.id + pid) % 5),
           ((j.id * 7 + pid * 3) % 17) / 2, ((j.id * 3 + pid) % 6),
           case when (j.id + pid) % 11 = 0 then 'no_jugo' else 'jugó' end
    from jugadores j join partidos p on p.id = pid
    where j.liga_id = lid and j.equipo in (p.equipo_local, p.equipo_visitante);
    update partidos p set
      puntos_local = (select coalesce(sum(e.puntos),0) from estadisticas_partido e join jugadores j on j.id=e.jugador_id where e.partido_id=pid and j.equipo=p.equipo_local and e.estado='jugó'),
      puntos_visitante = (select coalesce(sum(e.puntos),0) from estadisticas_partido e join jugadores j on j.id=e.jugador_id where e.partido_id=pid and j.equipo=p.equipo_visitante and e.estado='jugó')
    where p.id = pid;
  end loop;
end $$;
select fase, equipo_local, puntos_local, puntos_visitante, equipo_visitante, estado from partidos where liga_id='b8a16023-67d2-4b98-a1a6-e4eeeea8c4d9' order by fecha;

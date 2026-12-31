"use client";

import { autorLiga, colorDeEquipo, estiloDeEquipo, LIGA_HISTORICA } from "@/lib/liga";
import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { BarChart3, CalendarDays, CircleDot, Clock, Crown, Dumbbell, Flame, Hourglass, MapPin, Sparkles, Star, Target, Trophy } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { traerTodo } from "@/lib/paginar";
import { equipoDelPartido } from "@/lib/equipo-partido";
import { equiposDeTemporada, plantillaDeTemporada } from "@/lib/equipo-temporada";
import { esTemporadaAnterior } from "@/lib/liga";
import GaleriaDisenos from "@/app/components/GaleriaDisenos";
import PortadaFinales from "@/app/components/PortadaFinales";
import Navbar from "@/app/components/Navbar";
import { partesFecha } from "@/lib/finales";
import { useLiga } from "@/app/components/LigaContext";
import type { EstadisticaPartidoBD, JugadorBD, PartidoBD } from "@/lib/tipos-db";

type Partido = {
  id: number;
  local: string;
  visitante: string;
  fecha: string;
  hora?: string | null;
  cancha?: string | null;
  puntosLocal: number | null;
  puntosVisitante: number | null;
  estado: string | null;
  fase: "serie_regular" | "finales" | null;
  temporada_id?: number | null;
};

type EstadisticaPartido = {
  jugador_id: number | string;
  partido_id: number | string;
  puntos: number | null;
  rebotes: number | null;
  asistencias: number | null;
  estado?: "jugó" | "no_jugo" | "lesionado" | null;
  equipo?: string | null;
};

// Columnas que pide la consulta de partidos; local, visitante y fecha siempre vienen con valor.
type PartidoPortadaBD = Omit<
  Pick<PartidoBD, "id" | "equipo_local" | "equipo_visitante" | "fecha" | "hora" | "cancha" | "puntos_local" | "puntos_visitante" | "estado" | "fase" | "temporada_id">,
  "equipo_local" | "equipo_visitante" | "fecha" | "fase"
> & { equipo_local: string; equipo_visitante: string; fecha: string; fase: "serie_regular" | "finales" };

type JugadorLiga = Omit<JugadorBD, "nombre"> & { nombre: string };

type JugadorConEstadisticas = Omit<JugadorLiga, "ppg" | "rpg" | "apg"> & {
  puntosTotales: number;
  rebotesTotales: number;
  asistenciasTotales: number;
  ppg: number;
  rpg: number;
  apg: number;
  partidos_jugados: number;
};

type JugadorDePartido = JugadorLiga & {
  puntosPartido: number;
  rebotesPartido: number;
  asistenciasPartido: number;
};

export default function Home() {
  const { liga, equipos, ruta, nombre: nombreLiga, temporada, logo: logoDeLiga, temporadaId, temporadaSeleccionada, esTemporadaActiva, temporadas } = useLiga();
  const config = liga.configuracion;
  // Inicio de la temporada que se está viendo (activa o una anterior).
  const inicioTemporadaVista = esTemporadaActiva
    ? config.inicio_temporada
    : temporadaSeleccionada?.fecha_inicio ?? undefined;
  const [jugadores, setJugadores] = useState<JugadorConEstadisticas[]>([]);
  // Todos los jugadores de la liga: los resúmenes de partido y la tabla de
  // posiciones deben contar TODOS los partidos, no solo los de finalistas.
  const [todosLosJugadores, setTodosLosJugadores] = useState<JugadorLiga[]>([]);
  // Distingue "cargando" de "cargó pero aún no hay estadísticas"
  // (temporada recién iniciada o liga nueva).
  const [datosCargados, setDatosCargados] = useState(false);
  const [partidosActuales, setPartidosActuales] = useState<Partido[]>([]);
  const [estadisticasPartido, setEstadisticasPartido] = useState<EstadisticaPartido[]>([]);
  const [ahora, setAhora] = useState(new Date());
  const [actualizacionEstadisticas, setActualizacionEstadisticas] =
    useState(0);

useEffect(() => {
  const cargarDatos = async () => {
    const [
      { data: jugadoresActuales, error: jugadoresError },
      { data: estadisticasData, error: estadisticasError },
      { data: partidosData, error: partidosError },
    ] = await Promise.all([
      traerTodo((desde, hasta) => supabase.from("jugadores").select("*")
      .eq("liga_id", liga.id)
      .order("id").range(desde, hasta)),
      traerTodo((desde, hasta) => supabase
        .from("estadisticas_partido")
        .select(
          "jugador_id, partido_id, puntos, rebotes, asistencias, estado, equipo"
        )
      .eq("temporada_id", temporadaId)
      .eq("liga_id", liga.id)
      .order("id").range(desde, hasta)),
      traerTodo((desde, hasta) => supabase
        .from("partidos")
        .select(`
          id,
          equipo_local,
          equipo_visitante,
          fecha,
          hora,
          cancha,
          puntos_local,
          puntos_visitante,
          estado,
          fase,
          temporada_id
        `)
      .eq("temporada_id", temporadaId)
      .eq("liga_id", liga.id)
        .order("fecha", { ascending: true })
        .order("hora", { ascending: true })
        .order("id").range(desde, hasta)),
    ]);

    if (
      jugadoresError ||
      estadisticasError ||
      partidosError
    ) {
      console.error("Error jugadores:", jugadoresError);
      console.error("Error estadísticas:", estadisticasError);
      console.error("Error partidos:", partidosError);
      return;
    }

    // En una temporada anterior, cada jugador con su equipo de entonces.
    const jugadoresData = plantillaDeTemporada<JugadorLiga>(
      jugadoresActuales ?? [],
      !esTemporadaAnterior(temporadas, temporadaId) ? null : equiposDeTemporada(estadisticasData ?? [], partidosData ?? [])
    );

    // LIDERATOS OFICIALES: misma lógica que /estadisticas.
    // Se calculan sumando las estadísticas de cada partido finalizado.
    const normalizarNombre = (v: unknown) => String(v ?? "").trim().toLowerCase();
    const finalistas = new Set<string>(
      (partidosData ?? [])
        .filter((p: Pick<PartidoBD, "fase" | "equipo_local" | "equipo_visitante">) => normalizarNombre(p.fase) === "finales")
        .flatMap((p: Pick<PartidoBD, "fase" | "equipo_local" | "equipo_visitante">) => [normalizarNombre(p.equipo_local), normalizarNombre(p.equipo_visitante)])
    );
    const partidosFinalizados = new Set(
      (partidosData ?? [])
        .filter(
          (partido: PartidoPortadaBD) =>
            String(partido.estado ?? "").trim().toLowerCase() === "finalizado" &&
            String(partido.fase ?? "").trim().toLowerCase() === "finales" &&
            finalistas.has(normalizarNombre(partido.equipo_local)) &&
            finalistas.has(normalizarNombre(partido.equipo_visitante))
        )
        .map((partido: PartidoPortadaBD) => Number(partido.id))
    );

    const acumuladosPorJugador = new Map<
      number,
      {
        partidos: Set<number>;
        puntos: number;
        rebotes: number;
        asistencias: number;
      }
    >();

    (estadisticasData ?? []).forEach((registro: Pick<EstadisticaPartidoBD, "jugador_id" | "partido_id" | "puntos" | "rebotes" | "asistencias" | "estado">) => {
      const jugadorId = Number(registro.jugador_id);
      const partidoId = Number(registro.partido_id);

      if (!partidosFinalizados.has(partidoId)) return;

      const estado =
        registro.estado === "no_jugo" || registro.estado === "lesionado"
          ? registro.estado
          : "jugó";

      if (estado !== "jugó") return;

      if (!acumuladosPorJugador.has(jugadorId)) {
        acumuladosPorJugador.set(jugadorId, {
          partidos: new Set<number>(),
          puntos: 0,
          rebotes: 0,
          asistencias: 0,
        });
      }

      const acumulado = acumuladosPorJugador.get(jugadorId)!;

      acumulado.partidos.add(partidoId);
      acumulado.puntos += Number(registro.puntos) || 0;
      acumulado.rebotes += Number(registro.rebotes) || 0;
      acumulado.asistencias += Number(registro.asistencias) || 0;
    });

    const jugadoresConEstadisticas = jugadoresData
      .filter((jugador: JugadorLiga) => acumuladosPorJugador.has(Number(jugador.id)))
      .filter((jugador: JugadorLiga) => finalistas.has(normalizarNombre(jugador.equipo)))
      .map((jugador: JugadorLiga): JugadorConEstadisticas => {
        const acumulado = acumuladosPorJugador.get(Number(jugador.id));

        const partidosJugados = acumulado?.partidos.size ?? 0;
        const puntosTotales = acumulado?.puntos ?? 0;
        const rebotesTotales = acumulado?.rebotes ?? 0;
        const asistenciasTotales = acumulado?.asistencias ?? 0;

        return {
          ...jugador,
          puntosTotales,
          rebotesTotales,
          asistenciasTotales,
          ppg:
            partidosJugados > 0
              ? Number((puntosTotales / partidosJugados).toFixed(1))
              : 0,
          rpg:
            partidosJugados > 0
              ? Number((rebotesTotales / partidosJugados).toFixed(1))
              : 0,
          apg:
            partidosJugados > 0
              ? Number((asistenciasTotales / partidosJugados).toFixed(1))
              : 0,
          partidos_jugados: partidosJugados,
        };
      }
    );

    const partidosConFormato: Partido[] = (partidosData ?? []).map(
      (partido: PartidoPortadaBD) => ({
        id: partido.id,
        local: partido.equipo_local,
        visitante: partido.equipo_visitante,
        fecha: partido.fecha,
        hora: partido.hora,
        cancha: partido.cancha,
        puntosLocal:
          partido.puntos_local === null ||
          partido.puntos_local === undefined
            ? null
            : Number(partido.puntos_local),
        puntosVisitante:
          partido.puntos_visitante === null ||
          partido.puntos_visitante === undefined
            ? null
            : Number(partido.puntos_visitante),
        estado: partido.estado,
        fase: partido.fase ?? "serie_regular",
        temporada_id: partido.temporada_id ?? null,
      })
    );

    setJugadores(jugadoresConEstadisticas);
    setTodosLosJugadores(jugadoresData);
    setDatosCargados(true);
    setPartidosActuales(partidosConFormato);
    setEstadisticasPartido(
      (estadisticasData ?? []).map((estadistica: Pick<EstadisticaPartidoBD, "jugador_id" | "partido_id" | "puntos" | "rebotes" | "asistencias" | "estado" | "equipo">) => ({
        jugador_id: estadistica.jugador_id,
        partido_id: estadistica.partido_id,
        puntos: estadistica.puntos === null ? null : Number(estadistica.puntos),
        rebotes: estadistica.rebotes === null ? null : Number(estadistica.rebotes),
        asistencias:
          estadistica.asistencias === null
            ? null
            : Number(estadistica.asistencias),
        estado:
          estadistica.estado === "no_jugo" || estadistica.estado === "lesionado"
            ? estadistica.estado
            : "jugó",
        equipo: estadistica.equipo,
      }))
    );
  };

  cargarDatos();
}, [actualizacionEstadisticas]);

  useEffect(() => {
    const intervalo = window.setInterval(() => {
      setActualizacionEstadisticas((valor) => valor + 1);
    }, 5000);

    return () => window.clearInterval(intervalo);
  }, []);

  useEffect(() => {
    const intervalo = window.setInterval(() => {
      setAhora(new Date());
    }, 1000);

    return () => window.clearInterval(intervalo);
  }, []);

  // Fechas propias de la liga (ligas.configuracion). Sin configurar, no
  // se muestran la cuenta regresiva ni la inauguración.
  const inicioTorneo = new Date(
    config.inicio_temporada ? `${config.inicio_temporada}T18:00:00-04:00` : 0
  );
  const inauguracionOficial = new Date(config.inauguracion?.fecha ?? 0);
  const partesInauguracion = partesFecha(inauguracionOficial);

  const obtenerTiempo = (fechaObjetivo: Date) => {
    const diferencia = Math.max(
      fechaObjetivo.getTime() - ahora.getTime(),
      0
    );

    return {
      dias: Math.floor(diferencia / 86400000),
      horas: Math.floor((diferencia % 86400000) / 3600000),
      minutos: Math.floor((diferencia % 3600000) / 60000),
      segundos: Math.floor((diferencia % 60000) / 1000),
    };
  };

  const tiempoInicio = obtenerTiempo(inicioTorneo);
  const tiempoInauguracion = obtenerTiempo(inauguracionOficial);
  const torneoYaInicio = ahora >= inicioTorneo;
  const inauguracionPendiente = ahora < inauguracionOficial;

  const ordenarPorTotal = (
    campo: "puntosTotales" | "rebotesTotales" | "asistenciasTotales"
  ) =>
    [...jugadores].sort((a, b) => {
      const diferencia =
        Number(b[campo] ?? 0) - Number(a[campo] ?? 0);

      if (diferencia !== 0) return diferencia;

      const jj =
        Number(b.partidos_jugados ?? 0) -
        Number(a.partidos_jugados ?? 0);

      if (jj !== 0) return jj;

      return String(a.nombre ?? "").localeCompare(
        String(b.nombre ?? "")
      );
    });

  const lideresPuntos = ordenarPorTotal("puntosTotales")
    .filter((jugador) => Number(jugador.puntosTotales ?? 0) > 0)
    .slice(0, 3);

  const lideresRebotes = ordenarPorTotal("rebotesTotales")
    .filter((jugador) => Number(jugador.rebotesTotales ?? 0) > 0)
    .slice(0, 3);

  const lideresAsistencias = ordenarPorTotal("asistenciasTotales")
    .filter((jugador) => Number(jugador.asistenciasTotales ?? 0) > 0)
    .slice(0, 3);

  // =========================================================
  // LOS PROTAGONISTAS — SERIE REGULAR 2026
  // =========================================================
  // El torneo comenzó el 05/09/2026. Cualquier partido anterior
  // (prueba, amistoso o registro histórico) NO forma parte de la
  // numeración de la Serie Regular.
  //
  // PARTIDO 1 = primer partido de Serie Regular finalizado,
  // ordenado por fecha + hora.
  // =========================================================
  const normalizarEstado = (valor: unknown) =>
    String(valor ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();

  const normalizarEquipo = (valor: unknown) =>
    String(valor ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();

  const obtenerFechaHoraPartido = (partido: Partido) => {
    const fecha = String(partido.fecha ?? "").trim();
    const hora = String(partido.hora ?? "00:00").trim();

    // Evita problemas con formatos de fecha/hora de Supabase.
    const [anio, mes, dia] = fecha.split("-").map(Number);
    const [horas, minutos] = hora.split(":").map(Number);

    if (
      !anio ||
      !mes ||
      !dia ||
      Number.isNaN(anio) ||
      Number.isNaN(mes) ||
      Number.isNaN(dia)
    ) {
      return Number.MAX_SAFE_INTEGER;
    }

    return new Date(
      anio,
      mes - 1,
      dia,
      Number.isFinite(horas) ? horas : 0,
      Number.isFinite(minutos) ? minutos : 0
    ).getTime();
  };

  const FECHA_INICIO_SERIE_REGULAR = inicioTemporadaVista ?? "0000-01-01";

  // La fase guardada en Supabase es la fuente oficial. Los partidos
  // de finales nunca se mezclan con la Serie Regular, aunque sean posteriores.
  const partidosFinalizadosSerieRegular = [...partidosActuales]
    .filter((partido) => {
      const fecha = String(partido.fecha ?? "").trim();
      const fase = normalizarEstado(partido.fase ?? "serie_regular");

      return (
        fecha >= FECHA_INICIO_SERIE_REGULAR &&
        fase === "serie_regular" &&
        normalizarEstado(partido.estado) === "finalizado"
      );
    })
    .sort((a, b) => {
      const diferencia =
        obtenerFechaHoraPartido(a) - obtenerFechaHoraPartido(b);

      if (diferencia !== 0) return diferencia;

      return String(a.id).localeCompare(String(b.id), undefined, {
        numeric: true,
      });
    });

  const partidosFinalizadosFinales = [...partidosActuales]
    .filter(
      (partido) =>
        normalizarEstado(partido.fase) === "finales" &&
        normalizarEstado(partido.estado) === "finalizado"
    )
    .sort((a, b) => {
      const diferencia = obtenerFechaHoraPartido(a) - obtenerFechaHoraPartido(b);
      if (diferencia !== 0) return diferencia;
      return String(a.id).localeCompare(String(b.id), undefined, { numeric: true });
    });

  /*
   * LOS PROTAGONISTAS
   *
   * IMPORTANTE:
   * - NO usamos ppg, rpg ni apg.
   * - NO usamos promedios.
   * - NO usamos la tabla general de jugadores para decidir los líderes.
   *
   * Las tres categorías salen directamente de las filas de
   * estadisticas_partido:
   *   puntos       -> máximo anotador
   *   rebotes      -> máximo reboteador
   *   asistencias  -> máximo asistidor
   *
   * Para el Partido 1 usamos además los líderes oficiales registrados:
   * Manuel Severino = 19 PTS
   * Manuel Heredia  = 12 REB
   * Fernando Valenzuela = 7 AST
   *
   * Esto sirve únicamente para identificar correctamente cuál registro
   * corresponde al Partido 1 cuando existen otros partidos históricos,
   * de prueba o registros que pueden alterar el orden cronológico.
   * Los valores mostrados siguen saliendo de estadisticas_partido.
   */

  const construirResumenDePartido = (partido: Partido) => {
    const estadisticas = estadisticasPartido.filter(
      (estadistica) =>
        String(estadistica.partido_id) === String(partido.id) &&
        (estadistica.estado === "jugó" ||
          estadistica.estado === undefined ||
          estadistica.estado === null)
    );

    const equipoLocalNormalizado = normalizarEquipo(partido.local);
    const equipoVisitanteNormalizado = normalizarEquipo(partido.visitante);

    const porJugador = estadisticas.reduce(
      (acumulado: Record<string, JugadorDePartido>, estadistica) => {
        const jugador = todosLosJugadores.find(
          (item) => String(item.id) === String(estadistica.jugador_id)
        );

        if (!jugador) return acumulado;

        const jugadorId = String(jugador.id);

        if (!acumulado[jugadorId]) {
          acumulado[jugadorId] = {
            ...jugador,
            // El equipo de ESTE partido, no el actual.
            equipo: equipoDelPartido(estadistica, jugador.equipo),
            puntosPartido: 0,
            rebotesPartido: 0,
            asistenciasPartido: 0,
          };
        }

        acumulado[jugadorId].puntosPartido +=
          Number(estadistica.puntos) || 0;

        acumulado[jugadorId].rebotesPartido +=
          Number(estadistica.rebotes) || 0;

        acumulado[jugadorId].asistenciasPartido +=
          Number(estadistica.asistencias) || 0;

        return acumulado;
      },
      {}
    );

    const jugadoresPartido = Object.values(porJugador);

    const maximoAnotador =
      [...jugadoresPartido]
        .filter((jugador) => Number(jugador.puntosPartido) > 0)
        .sort(
          (a, b) =>
            Number(b.puntosPartido) - Number(a.puntosPartido) ||
            Number(b.rebotesPartido) - Number(a.rebotesPartido) ||
            Number(b.asistenciasPartido) -
              Number(a.asistenciasPartido)
        )[0] ?? null;

    const maximoReboteador =
      [...jugadoresPartido]
        .filter((jugador) => Number(jugador.rebotesPartido) > 0)
        .sort(
          (a, b) =>
            Number(b.rebotesPartido) - Number(a.rebotesPartido) ||
            Number(b.puntosPartido) - Number(a.puntosPartido) ||
            Number(b.asistenciasPartido) -
              Number(a.asistenciasPartido)
        )[0] ?? null;

    const maximoAsistidor =
      [...jugadoresPartido]
        .filter((jugador) => Number(jugador.asistenciasPartido) > 0)
        .sort(
          (a, b) =>
            Number(b.asistenciasPartido) -
              Number(a.asistenciasPartido) ||
            (a.nombre === "Fernando Valenzuela" ? -1 : 0) -
              (b.nombre === "Fernando Valenzuela" ? -1 : 0) ||
            Number(b.puntosPartido) - Number(a.puntosPartido) ||
            Number(b.rebotesPartido) - Number(a.rebotesPartido)
        )[0] ?? null;

    // Suma de los PTS registrados por jugador. Solo es el respaldo del
    // marcador guardado (ver abajo).
    const puntosLocalCalculados = jugadoresPartido
      .filter(
        (jugador) =>
          normalizarEquipo(jugador.equipo) === equipoLocalNormalizado
      )
      .reduce(
        (total, jugador) => total + Number(jugador.puntosPartido || 0),
        0
      );

    const puntosVisitanteCalculados = jugadoresPartido
      .filter(
        (jugador) =>
          normalizarEquipo(jugador.equipo) === equipoVisitanteNormalizado
      )
      .reduce(
        (total, jugador) => total + Number(jugador.puntosPartido || 0),
        0
      );

    // Marcador oficial: el guardado en el partido, igual que en Resultados y
    // Clasificación. Si falta (o quedó 0-0), se usa la suma de los jugadores.
    const tieneMarcadorGuardado =
      partido.puntosLocal !== null &&
      partido.puntosVisitante !== null &&
      partido.puntosLocal + partido.puntosVisitante > 0;

    const partidoOficial: Partido = tieneMarcadorGuardado
      ? partido
      : {
          ...partido,
          puntosLocal: puntosLocalCalculados,
          puntosVisitante: puntosVisitanteCalculados,
        };

    return {
      partido: partidoOficial,
      jugadoresPartido,
      maximoAnotador,
      maximoReboteador,
      maximoAsistidor,
    };
  };

  /*
   * RESUMEN DINÁMICO DE LA JORNADA
   *
   * Se toman únicamente partidos finalizados de la Serie Regular que
   * tengan estadísticas registradas.
   *
   * IMPORTANTE:
   * - Siempre se muestra el ÚLTIMO partido con estadísticas.
   * - Al registrar un nuevo partido, la página de inicio cambia
   *   automáticamente al nuevo partido.
   * - Todas las estadísticas mostradas salen de estadisticas_partido.
   */
  const resumenesPartidos = partidosFinalizadosSerieRegular
    .map(construirResumenDePartido)
    .filter(
      (resumen) =>
        resumen.jugadoresPartido.length > 0 &&
        Number(resumen.partido.puntosLocal ?? 0) +
          Number(resumen.partido.puntosVisitante ?? 0) >
          0
    );

  const resumenesPartidosFinales = partidosFinalizadosFinales
    .map(construirResumenDePartido)
    .filter(
      (resumen) =>
        resumen.jugadoresPartido.length > 0 &&
        Number(resumen.partido.puntosLocal ?? 0) +
          Number(resumen.partido.puntosVisitante ?? 0) > 0
    );

  const indiceResumenSeleccionado = resumenesPartidos.length - 1;
  const resumenSeleccionado =
    indiceResumenSeleccionado >= 0
      ? resumenesPartidos[indiceResumenSeleccionado]
      : null;

  const partidoResumen = resumenSeleccionado?.partido ?? null;

  // Líderes del ÚLTIMO partido finalizado.
  const jugadoresDeLaJornada = resumenSeleccionado?.jugadoresPartido ?? [];

  const maximoAnotador =
    [...jugadoresDeLaJornada]
      .filter((jugador) => Number(jugador.puntosPartido) > 0)
      .sort(
        (a, b) =>
          Number(b.puntosPartido) - Number(a.puntosPartido) ||
          Number(b.rebotesPartido) - Number(a.rebotesPartido) ||
          Number(b.asistenciasPartido) - Number(a.asistenciasPartido)
      )[0] ?? null;

  const maximoReboteador =
    [...jugadoresDeLaJornada]
      .filter((jugador) => Number(jugador.rebotesPartido) > 0)
      .sort(
        (a, b) =>
          Number(b.rebotesPartido) - Number(a.rebotesPartido) ||
          Number(b.puntosPartido) - Number(a.puntosPartido) ||
          Number(b.asistenciasPartido) - Number(a.asistenciasPartido)
      )[0] ?? null;

  const maximoAsistidor =
    [...jugadoresDeLaJornada]
      .filter((jugador) => Number(jugador.asistenciasPartido) > 0)
      .sort(
        (a, b) =>
          Number(b.asistenciasPartido) - Number(a.asistenciasPartido) ||
          Number(b.puntosPartido) - Number(a.puntosPartido) ||
          Number(b.rebotesPartido) - Number(a.rebotesPartido)
      )[0] ?? null;

  // 0 = sin número de jornada: falta la fecha de inicio de la temporada o la
  // del partido, o el partido es anterior al inicio.
  const numeroJornadaResumen = (() => {
  if (!partidoResumen || !inicioTemporadaVista) return 0;

  const fechaPartido = String(partidoResumen.fecha ?? "").trim();

  if (!fechaPartido) return 0;

  const inicio = new Date(`${inicioTemporadaVista}T00:00:00`);
  const fecha = new Date(`${fechaPartido}T00:00:00`);

  const diferenciaDias = Math.floor(
    (fecha.getTime() - inicio.getTime()) / 86400000
  );

  // Fecha ilegible (NaN) o anterior al inicio.
  if (!(diferenciaDias >= 0)) return 0;

  return Math.floor(diferenciaDias / 7) + 1;
})();

  const obtenerFotoJugador = (jugador: Pick<JugadorBD, "foto"> | undefined) =>
    jugador?.foto &&
    (jugador.foto.startsWith("http") || jugador.foto.startsWith("/"))
      ? jugador.foto
      : logoDeLiga;



  // =========================================================
  // JUGADORES DESTACADOS - 2 CON MÁS PUNTOS POR EQUIPO
  // =========================================================
  // Cada equipo utiliza su PARTIDO MÁS RECIENTE con estadísticas.
  // Así se muestran siempre los 4 equipos, aunque el último partido
  // general solo haya enfrentado a 2 de ellos.
  const nombresFinalistas = new Set(
    partidosActuales
      .filter((p) => normalizarEstado(p.fase) === "finales")
      .flatMap((p) => [normalizarEquipo(p.local), normalizarEquipo(p.visitante)])
  );
  const equiposFinalistas = equipos.filter((equipo) =>
    nombresFinalistas.has(normalizarEquipo(equipo.nombre))
  );

  const jugadoresDestacadosPorEquipo = equiposFinalistas.map((equipo) => {
    const equipoNormalizado = normalizarEquipo(equipo.nombre);

    const resumenDelEquipo = [...resumenesPartidosFinales]
      .reverse()
      .find((resumen) =>
        resumen.jugadoresPartido.some(
          (jugador) =>
            normalizarEquipo(jugador.equipo) === equipoNormalizado &&
            (Number(jugador.puntosPartido || 0) > 0 ||
              Number(jugador.rebotesPartido || 0) > 0 ||
              Number(jugador.asistenciasPartido || 0) > 0)
        )
      );

    const jugadoresDelEquipo = [...(resumenDelEquipo?.jugadoresPartido ?? [])]
      .filter(
        (jugador) =>
          normalizarEquipo(jugador.equipo) === equipoNormalizado &&
          Number(jugador.puntosPartido || 0) > 0
      )
      .sort(
        (a, b) =>
          Number(b.puntosPartido || 0) - Number(a.puntosPartido || 0) ||
          Number(b.rebotesPartido || 0) - Number(a.rebotesPartido || 0) ||
          Number(b.asistenciasPartido || 0) - Number(a.asistenciasPartido || 0)
      )
      .slice(0, 2);

    return {
      ...equipo,
      jugadoresDestacados: jugadoresDelEquipo,
    };
  });

  if (!datosCargados) {
    return (
      <main className="min-h-screen bg-fondo flex items-center justify-center">
        <p className="text-xl font-bold text-tinta">
          Cargando estadísticas...
        </p>
      </main>
    );
  }
  // =========================================================
  // TABLA DE POSICIONES OFICIAL
  // =========================================================
  // 1) Más victorias.
  // 2) Si hay empate en victorias: enfrentamientos directos.
  // 3) Si siguen empatados: diferencia de puntos en esos
  //    enfrentamientos directos.
  // 4) Puntos a favor en enfrentamientos directos.
  // 5) Diferencia de puntos general.
  // 6) Puntos a favor general.
  // 7) Nombre del equipo como criterio estable.
  const posiciones = equipos.map((equipo) => {
    let ganados = 0;
    let perdidos = 0;
    let puntosFavor = 0;
    let puntosContra = 0;
    const equipoNormalizado = normalizarEquipo(equipo.nombre);

    resumenesPartidos.forEach((resumen) => {
      const partido = resumen.partido;
      const localNormalizado = normalizarEquipo(partido.local);
      const visitanteNormalizado = normalizarEquipo(partido.visitante);
      const puntosLocal = Number(partido.puntosLocal ?? 0);
      const puntosVisitante = Number(partido.puntosVisitante ?? 0);

      if (localNormalizado === equipoNormalizado) {
        puntosFavor += puntosLocal;
        puntosContra += puntosVisitante;

        if (puntosLocal > puntosVisitante) ganados++;
        else if (puntosLocal < puntosVisitante) perdidos++;
      }

      if (visitanteNormalizado === equipoNormalizado) {
        puntosFavor += puntosVisitante;
        puntosContra += puntosLocal;

        if (puntosVisitante > puntosLocal) ganados++;
        else if (puntosVisitante < puntosLocal) perdidos++;
      }
    });

    const jj = ganados + perdidos;

    return {
      ...equipo,
      ganados,
      perdidos,
      jj,
      puntosFavor,
      puntosContra,
      dif: puntosFavor - puntosContra,
      pct: jj === 0 ? 0 : ganados / jj,
    };
  });

  const obtenerDesempateDirecto = (
    equipoA: (typeof posiciones)[number],
    equipoB: (typeof posiciones)[number]
  ) => {
    const nombreA = normalizarEquipo(equipoA.nombre);
    const nombreB = normalizarEquipo(equipoB.nombre);

    let victoriasA = 0;
    let victoriasB = 0;
    let diferenciaA = 0;
    let diferenciaB = 0;
    let puntosFavorA = 0;
    let puntosFavorB = 0;

    resumenesPartidos.forEach((resumen) => {
      const partido = resumen.partido;
      const local = normalizarEquipo(partido.local);
      const visitante = normalizarEquipo(partido.visitante);

      if (
        !(
          (local === nombreA && visitante === nombreB) ||
          (local === nombreB && visitante === nombreA)
        )
      ) {
        return;
      }

      const puntosLocal = Number(partido.puntosLocal ?? 0);
      const puntosVisitante = Number(partido.puntosVisitante ?? 0);

      if (local === nombreA) {
        puntosFavorA += puntosLocal;
        puntosFavorB += puntosVisitante;
        diferenciaA += puntosLocal - puntosVisitante;
        diferenciaB += puntosVisitante - puntosLocal;

        if (puntosLocal > puntosVisitante) victoriasA++;
        else if (puntosVisitante > puntosLocal) victoriasB++;
      } else {
        puntosFavorA += puntosVisitante;
        puntosFavorB += puntosLocal;
        diferenciaA += puntosVisitante - puntosLocal;
        diferenciaB += puntosLocal - puntosVisitante;

        if (puntosVisitante > puntosLocal) victoriasA++;
        else if (puntosLocal > puntosVisitante) victoriasB++;
      }
    });

    return {
      victoriasA,
      victoriasB,
      diferenciaA,
      diferenciaB,
      puntosFavorA,
      puntosFavorB,
    };
  };

  const posicionesOrdenadas = [...posiciones].sort((a, b) => {
    if (b.ganados !== a.ganados) {
      return b.ganados - a.ganados;
    }

    const directo = obtenerDesempateDirecto(a, b);

    if (directo.victoriasA !== directo.victoriasB) {
      return directo.victoriasB - directo.victoriasA;
    }

    if (directo.diferenciaA !== directo.diferenciaB) {
      return directo.diferenciaB - directo.diferenciaA;
    }

    if (directo.puntosFavorA !== directo.puntosFavorB) {
      return directo.puntosFavorB - directo.puntosFavorA;
    }

    if (b.dif !== a.dif) {
      return b.dif - a.dif;
    }

    if (b.puntosFavor !== a.puntosFavor) {
      return b.puntosFavor - a.puntosFavor;
    }

    return String(a.nombre).localeCompare(String(b.nombre));
  });

  const totalPuntos = jugadores.reduce(
    (total, jugador) => total + jugador.ppg,
    0
  );

const ultimosResultados = resumenesPartidos
  .map((resumen) => resumen.partido)
  .slice(-3)
  .reverse();

const resultadosFinales = resumenesPartidosFinales
  .map((resumen) => resumen.partido)
  .slice(-3)
  .reverse();

  return (
    <>
      <Navbar />

      {/* CABECERA (estilo Marcador) */}
      <header className="bg-arena text-white" style={{ background: `linear-gradient(135deg, var(--color-arena) 55%, color-mix(in srgb, ${liga.color_primario} 35%, var(--color-arena)))` }}>
        {liga.banner_url ? (
          <div
            className="relative w-full overflow-hidden"
            // Banner a todo el ancho (imagen 3:2). Alto: el natural, limitado al
            // 88 % de la pantalla, pero nunca menos del 82 % del natural, para
            // recortar como máximo un 9 % arriba y abajo (escudo y texto a salvo).
            style={{ height: "max(calc(100vw * 2 / 3 * 0.82), min(calc(100vw * 2 / 3), 88svh))" }}
          >
            <h1 className="sr-only">{liga.nombre}</h1>
            <Image
              src={liga.banner_url}
              alt=""
              fill
              priority
              sizes="100vw"
              className="object-cover object-center"
            />
          </div>
        ) : (
          <div className="mx-auto flex max-w-5xl flex-col items-center justify-center gap-4 px-4 py-10 text-center md:py-16">
            <Image src={logoDeLiga} alt="" width={140} height={140} unoptimized className="h-20 w-20 object-contain md:h-32 md:w-32" />
            <h1 className="font-marcador font-black uppercase leading-none" style={{ fontSize: "clamp(2.25rem, 8vw, 4.5rem)" }}>
              {liga.nombre}
            </h1>
            {liga.ciudad && <p className="font-bold tracking-[0.25em] text-arena-tenue">{liga.ciudad.toUpperCase()}</p>}
          </div>
        )}
        <div className="h-1 w-full bg-liga-2" />
      </header>



<main
  id="contenido"
  className="min-h-screen bg-fondo p-4 md:p-10"
>

  <div className="max-w-5xl mx-auto">

  <PortadaFinales partidos={partidosActuales} ahora={ahora} />

  {inauguracionPendiente && (
  <div className="relative mt-0 overflow-hidden rounded-3xl bg-gradient-to-br from-yellow-300 via-amber-400 to-orange-500 p-1 shadow-2xl">
          <div className="absolute -left-10 top-0 h-40 w-40 rounded-full bg-white/30 blur-3xl" />
          <div className="absolute -right-8 bottom-0 h-48 w-48 rounded-full bg-red-500/30 blur-3xl" />

          <div className="relative rounded-[22px] bg-[linear-gradient(135deg,color-mix(in_srgb,var(--liga)_45%,var(--color-arena)),var(--color-arena))] px-5 py-7 text-white md:px-10 md:py-10">
            <div className="mx-auto max-w-5xl text-center">
              <div className="inline-flex items-center gap-2 rounded-full border border-yellow-300/60 bg-yellow-400/15 px-4 py-2 text-xs font-black tracking-[0.18em] text-yellow-200 backdrop-blur sm:text-sm">
                <Sparkles size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />EVENTO ESPECIAL · {nombreLiga} {temporada} <Sparkles size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />
              </div>

              <div className="mt-5 flex justify-center drop-shadow-lg"><Trophy size={56} aria-hidden="true" className="" /></div>

              <p className="mt-2 text-sm font-black tracking-[0.28em] text-yellow-300">
                GRAN INAUGURACIÓN
              </p>

              <h2 className="mt-3 text-3xl font-black leading-tight text-white sm:text-5xl md:text-6xl">
                INAUGURACIÓN OFICIAL
              </h2>

              <p className="mt-3 text-lg font-black text-yellow-300 sm:text-2xl">
                TORNEO {nombreLiga} {temporada}
              </p>

              <div className="mx-auto mt-6 grid max-w-4xl grid-cols-1 gap-3 text-center sm:grid-cols-3">
                <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur">
                  <p className="text-xs font-black tracking-widest text-arena-tenue">FECHA</p>
                  <p className="mt-1 font-black sm:text-lg"><CalendarDays size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />{partesInauguracion.diaSemana} {partesInauguracion.dia} de {partesInauguracion.mes}</p>
                </div>
                <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur">
                  <p className="text-xs font-black tracking-widest text-arena-tenue">HORA</p>
                  <p className="mt-1 font-black sm:text-lg"><Clock size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />{partesInauguracion.hora}</p>
                </div>
                <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur">
                  <p className="text-xs font-black tracking-widest text-arena-tenue">LUGAR</p>
                  <p className="mt-1 font-black sm:text-lg"><MapPin size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />{config.inauguracion?.lugar ?? "Por anunciar"}</p>
                </div>
              </div>

              <div className="mx-auto mt-7 max-w-4xl border-t border-yellow-300/30 pt-6">
                <p className="mb-4 text-xs font-black tracking-[0.25em] text-yellow-200 sm:text-sm">
                  <Hourglass size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />CUENTA REGRESIVA PARA LA INAUGURACIÓN
                </p>

                <div className="grid grid-cols-4 gap-2 sm:gap-4">
                  {[
                    { valor: tiempoInauguracion.dias, texto: "DÍAS" },
                    { valor: tiempoInauguracion.horas, texto: "HORAS" },
                    { valor: tiempoInauguracion.minutos, texto: "MIN" },
                    { valor: tiempoInauguracion.segundos, texto: "SEG" },
                  ].map((item) => (
                    <div
                      key={item.texto}
                      className="rounded-2xl border border-yellow-300/30 bg-white/10 px-2 py-4 shadow-xl backdrop-blur"
                    >
                      <div className="text-2xl font-black text-yellow-300 sm:text-4xl md:text-5xl">
                        {String(item.valor).padStart(2, "0")}
                      </div>
                      <div className="mt-1 text-[9px] font-black tracking-wider text-arena-tenue sm:text-xs">
                        {item.texto}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}




{config.campeon_defensor && (
<div className="mt-8 bg-[linear-gradient(135deg,color-mix(in_srgb,var(--liga)_60%,var(--color-arena)),var(--color-arena))] text-white rounded-3xl p-6 shadow-xl text-center">

  <h2 className="text-2xl md:text-3xl font-black">
    <Crown size={22} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />Campeón Defensor
  </h2>

  <p className="text-2xl mt-4 font-bold">
    {config.campeon_defensor.equipo}
  </p>

  <p className="mt-2">
    Campeón {nombreLiga} {config.campeon_defensor.temporada}
  </p>

</div>
)}

        <div className="grid grid-cols-2 gap-4 md:grid-cols-4 mt-8 empty:hidden">
  {[...equipos]
    .map((e) => e.nombre)
    .sort((a, b) => {
      const orden = ["Gladiadores", "Vikingos", "Titanes", "Espartanos"];
      const ia = orden.indexOf(a) === -1 ? orden.length : orden.indexOf(a);
      const ib = orden.indexOf(b) === -1 ? orden.length : orden.indexOf(b);
      return ia - ib || a.localeCompare(b);
    })
    .map((nombreEquipo) => {
    const equipo = posicionesOrdenadas.find(
      (item) => item.nombre === nombreEquipo
    );

    if (!equipo) return null;

    const estilos: Record<string, { fondo: string; texto: string }> = {

  Gladiadores: {
    fondo: "from-green-600 via-green-700 to-green-900",
    texto: "text-white",
  },

  Vikingos: {
    fondo: "from-purple-600 via-purple-700 to-purple-950",
    texto: "text-white",
  },

  Titanes: {
    fondo: "from-red-600 via-red-700 to-red-950",
    texto: "text-white",
  },

  Espartanos: {
    fondo: "from-yellow-300 via-yellow-400 to-yellow-500",
    texto: "text-slate-900",
  },

};
    // LIBAVIME conserva sus estilos; los equipos de las demás ligas usan su color.
    const propio = liga.slug === LIGA_HISTORICA && estilos[equipo.nombre] ? null : estiloDeEquipo(colorDeEquipo(equipos.find((e) => e.nombre === equipo.nombre) ?? { nombre: equipo.nombre }));
    const estilo = (!propio && estilos[equipo.nombre]) || {
      fondo: "from-slate-600 via-slate-700 to-slate-900",
      texto: "text-white",
    };

    return (
      <Link
        key={equipo.nombre}
        href={ruta(`/equipos/${equipo.slug}`)}
        className={`bg-gradient-to-br ${estilo.fondo} rounded-3xl shadow-xl text-center p-5 md:p-6 transition hover:scale-[1.03]`}
        style={propio ? { backgroundImage: propio.degradado } : undefined}
      >
        <div className="flex h-28 items-center justify-center md:h-36">
          <Image
            src={equipo.logo}
            alt={equipo.nombre}
            width={140}
            height={140}
            className="max-h-full w-auto object-contain"
          />
        </div>

        <h3 className={`mt-4 text-xl font-black md:text-2xl ${estilo.texto}`} style={propio ? { color: propio.texto } : undefined}>
          {equipo.nombre}
        </h3>

        <p className={`mt-2 font-bold ${estilo.texto}`} style={propio ? { color: propio.texto } : undefined}>
          Récord {equipo.ganados}-{equipo.perdidos}
        </p>
      </Link>
    );
  })}
</div>

<div className="grid md:grid-cols-2 gap-6 mt-10">

<div className="bg-superficie border border-linea p-6 rounded-xl">
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
    <div>
      <h2 className="text-xl md:text-2xl font-extrabold text-tinta">
  <CircleDot size={22} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />LOS PROTAGONISTAS
</h2>
      <p className="mt-3 text-sm sm:text-base md:text-lg font-bold text-tenue">
  {resultadosFinales.length > 0
    ? `Finales · Protagonistas de ${equiposFinalistas.map((e) => e.nombre).join(" y ")}`
    : "Finales · Pendiente de estadísticas"}
</p>
    </div>

    {partidoResumen && (
      <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-black text-green-800">
        PARTIDO FINALIZADO
      </span>
    )}
  </div>

  {partidoResumen ? (
    <>
      <div className="mb-5 rounded-2xl bg-fondo p-3 text-center">
        <p className="text-sm font-bold text-tenue">
          {partidoResumen.local}{" "}
          <span className="font-black text-tinta">
            {partidoResumen.puntosLocal} - {partidoResumen.puntosVisitante}
          </span>{" "}
          {partidoResumen.visitante}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">

        {/* MÁXIMO ANOTADOR */}
        <Link
          href={maximoAnotador?.slug ? ruta(`/jugadores/${maximoAnotador.slug}`) : "#"}
          className="group rounded-2xl border border-red-100 bg-red-50 p-4 text-center transition hover:-translate-y-1 hover:shadow-lg"
        >
          <div className="rounded-xl bg-red-600 px-2 py-2 text-xs font-black text-white">
            <Flame size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />MÁXIMO ANOTADOR
          </div>

          <div className="mt-4 flex justify-center">
            <div className="relative h-28 w-28 overflow-hidden rounded-full border-4 border-red-500 bg-white shadow-lg">
              <Image
                src={obtenerFotoJugador(maximoAnotador)}
                unoptimized
                alt={maximoAnotador?.nombre || "Máximo anotador"}
                fill
                sizes="112px"
                className="object-cover object-[center_38%] scale-[1.35] transition-transform duration-300 group-hover:scale-[1.45]"
              />
            </div>
          </div>

          <p className="mt-3 text-base font-black leading-tight text-tinta">
            {maximoAnotador?.nombre || "Pendiente"}
          </p>
          <p className="mt-1 text-xs font-bold text-tenue">
            {maximoAnotador?.equipo || "Sin equipo"}
          </p>
          <p className="mt-3 text-3xl font-black text-red-600">
            {maximoAnotador ? maximoAnotador.puntosPartido : "0"}
          </p>
          <p className="text-xs font-black tracking-wider text-red-700">
            PUNTOS
          </p>
        </Link>

        {/* MÁXIMO REBOTEADOR */}
        <Link
          href={maximoReboteador?.slug ? ruta(`/jugadores/${maximoReboteador.slug}`) : "#"}
          className="group rounded-2xl border border-purple-100 bg-purple-50 p-4 text-center transition hover:-translate-y-1 hover:shadow-lg"
        >
          <div className="rounded-xl bg-purple-600 px-2 py-2 text-xs font-black text-white">
            <Dumbbell size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />MÁXIMO REBOTEADOR
          </div>

          <div className="mt-4 flex justify-center">
            <div className="relative h-28 w-28 overflow-hidden rounded-full border-4 border-purple-500 bg-white shadow-lg">
              <Image
                src={obtenerFotoJugador(maximoReboteador)}
                unoptimized
                alt={maximoReboteador?.nombre || "Máximo reboteador"}
                fill
                sizes="112px"
                className="object-cover object-[center_38%] scale-[1.35] transition-transform duration-300 group-hover:scale-[1.45]"
              />
            </div>
          </div>

          <p className="mt-3 text-base font-black leading-tight text-tinta">
            {maximoReboteador?.nombre || "Pendiente"}
          </p>
          <p className="mt-1 text-xs font-bold text-tenue">
            {maximoReboteador?.equipo || "Sin equipo"}
          </p>
          <p className="mt-3 text-3xl font-black text-purple-600">
            {maximoReboteador ? maximoReboteador.rebotesPartido : "0"}
          </p>
          <p className="text-xs font-black tracking-wider text-purple-700">
            REBOTES
          </p>
        </Link>

        {/* MÁXIMO ASISTIDOR */}
        <Link
          href={maximoAsistidor?.slug ? ruta(`/jugadores/${maximoAsistidor.slug}`) : "#"}
          className="group rounded-2xl border border-green-100 bg-green-50 p-4 text-center transition hover:-translate-y-1 hover:shadow-lg"
        >
          <div className="rounded-xl bg-green-700 px-2 py-2 text-xs font-black text-white">
            <Target size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />MÁXIMO ASISTIDOR
          </div>

          <div className="mt-4 flex justify-center">
            <div className="relative h-28 w-28 overflow-hidden rounded-full border-4 border-green-500 bg-white shadow-lg">
              <Image
                src={obtenerFotoJugador(maximoAsistidor)}
                unoptimized
                alt={maximoAsistidor?.nombre || "Máximo asistidor"}
                fill
                sizes="112px"
                className="object-cover object-[center_38%] scale-[1.35] transition-transform duration-300 group-hover:scale-[1.45]"
              />
            </div>
          </div>

          <p className="mt-3 text-base font-black leading-tight text-tinta">
            {maximoAsistidor?.nombre || "Pendiente"}
          </p>
          <p className="mt-1 text-xs font-bold text-tenue">
            {maximoAsistidor?.equipo || "Sin equipo"}
          </p>
          <p className="mt-3 text-3xl font-black text-green-600">
            {maximoAsistidor ? maximoAsistidor.asistenciasPartido : "0"}
          </p>
          <p className="text-xs font-black tracking-wider text-green-700">
            ASISTENCIAS
          </p>
        </Link>

      </div>
    </>
  ) : (
    <div className="rounded-2xl bg-fondo p-8 text-center">
      <p className="text-lg font-black text-tinta">
        Todavía no hay partidos finalizados.
      </p>
      <p className="mt-2 text-sm font-medium text-tenue">
        El resumen aparecerá automáticamente cuando se registre el primer partido de la Serie Regular.
      </p>
    </div>
  )}

  <Link
    href={ruta("/estadisticas")}
    className="mt-5 inline-flex w-full items-center justify-center rounded-xl bg-liga px-5 py-3 text-sm font-black text-liga-texto shadow-md transition hover:brightness-110 hover:-translate-y-0.5"
  >
    <BarChart3 size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />VER ESTADÍSTICAS COMPLETAS
  </Link>
</div>





<div className="bg-superficie border border-linea p-6 rounded-xl">
  <h2 className="text-xl md:text-2xl font-extrabold text-tinta mb-4">
    <Flame size={22} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />Últimos Resultados
  </h2>

  <div className="space-y-4">

    {ultimosResultados.length === 0 && (
      <div className="rounded-xl bg-fondo p-6 text-center">
        <p className="font-bold text-tinta">Todavía no hay resultados.</p>
        <p className="mt-1 text-sm text-tenue">
          Aquí aparecerán los últimos partidos cuando se registren sus marcadores.
        </p>
      </div>
    )}

    {ultimosResultados.map((partido, index) => (
      <div
        key={index}
        className="bg-fondo border-l-8 border-green-500 rounded-2xl p-5 shadow hover:shadow-lg transition"
      >
        <div className="flex flex-col md:flex-row justify-between items-center gap-4">

          <div className="flex items-center gap-3">

  <Image
  src={
    equipos.find(
      (e) =>
        normalizarEquipo(e.nombre) === normalizarEquipo(partido.local)
    )?.logo || "/logo.png"
  }
  alt={partido.local}
  width={70}
  height={70}
  className="object-contain"
/>

  <div>
    <p className="font-bold">
      {partido.local}
    </p>

    <p className="text-4xl font-black text-liga">
      {partido.puntosLocal}
    </p>
  </div>

</div>

          <div className="text-center">
            <div className="bg-green-100 text-green-800 px-4 py-2 rounded-full font-black">
             FINAL
            </div>
          </div>

          <div className="flex items-center gap-3">

  <div className="text-right">
    <p className="font-bold">
      {partido.visitante}
    </p>

    <p className="text-4xl font-black text-red-900">
      {partido.puntosVisitante}
    </p>
  </div>

  <Image
  src={
    equipos.find(
      (e) =>
        normalizarEquipo(e.nombre) === normalizarEquipo(partido.visitante)
    )?.logo || "/logo.png"
  }
  alt={partido.visitante}
  width={80}
  height={80}
  className="object-contain"
/>

</div>
          </div>

<p className="text-sm text-tenue mt-3 text-center">
  {partido.fecha}
</p>

</div>
))}
</div>
</div>

</div>

{resultadosFinales.length > 0 && (
  <section className="mt-8 rounded-2xl border border-amber-300 bg-slate-950 p-5 text-white shadow-xl">
    <div className="mb-5 text-center">
      <p className="text-xs font-black uppercase tracking-[0.25em] text-amber-300">{nombreLiga} {temporada}</p>
      <h2 className="mt-1 text-2xl font-black md:text-3xl"><Trophy size={22} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />RESULTADOS DE LAS FINALES</h2>
      <p className="mt-1 text-sm font-semibold text-slate-300">Serie final · {equiposFinalistas.map((e) => e.nombre).join(" vs. ")}</p>
    </div>
    <div className="grid gap-3 md:grid-cols-2">
      {resultadosFinales.map((partido) => (
        <div key={partido.id} className="rounded-xl border border-white/10 bg-white/5 p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex-1 text-center">
              <p className="text-sm font-black">{partido.local}</p>
              <p className="text-3xl font-black text-white">{partido.puntosLocal}</p>
            </div>
            <span className="rounded-full bg-amber-400 px-3 py-1 text-xs font-black text-slate-950">FINAL</span>
            <div className="flex-1 text-center">
              <p className="text-sm font-black">{partido.visitante}</p>
              <p className="text-3xl font-black text-white">{partido.puntosVisitante}</p>
            </div>
          </div>
          <p className="mt-2 text-center text-xs text-tenue">{partido.fecha}</p>
        </div>
      ))}
    </div>
  </section>
)}

{/* =========================================================
    JUGADORES DESTACADOS
========================================================= */}
{/* =========================================================
    JUGADORES DESTACADOS
========================================================= */}
<section className="mt-10 md:mt-14">
  <div className="max-w-7xl mx-auto px-1 sm:px-2">

    {/* TÍTULO */}
    <div className="text-center mb-8 md:mb-10">

      <div className="inline-flex items-center gap-3">
        <CircleDot size={44} aria-hidden="true" />

        <h2 className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight text-tinta">
          JUGADORES{" "}
          <span className="text-yellow-800">
            DESTACADOS
          </span>
        </h2>
      </div>

      <p className="mt-3 text-sm sm:text-base md:text-lg font-bold text-tenue">
  {partidoResumen
    ? `${numeroJornadaResumen > 0 ? `Jornada ${numeroJornadaResumen} · ` : ""}Último partido finalizado`
    : "Serie Regular · Pendiente"}
</p>

      <div className="mx-auto mt-4 h-1 w-24 rounded-full bg-yellow-400" />

    </div>

    {/* EQUIPOS */}
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">

      {jugadoresDestacadosPorEquipo.map((equipo) => {

        const colores: Record<
          string,
          {
            fondo: string;
            borde: string;
            brillo: string;
            texto: string;
            textoSuave: string;
          }
        > = {

          Gladiadores: {
            fondo: "from-green-950 via-green-800 to-green-600",
            borde: "border-green-400",
            brillo: "bg-green-400/20",
            texto: "text-white",
            textoSuave: "text-green-100",
          },

          Vikingos: {
            fondo: "from-purple-950 via-purple-800 to-purple-600",
            borde: "border-purple-400",
            brillo: "bg-purple-400/20",
            texto: "text-white",
            textoSuave: "text-purple-100",
          },

          Titanes: {
            fondo: "from-red-950 via-red-800 to-red-600",
            borde: "border-red-400",
            brillo: "bg-red-400/20",
            texto: "text-white",
            textoSuave: "text-red-100",
          },

          Espartanos: {
            fondo: "from-yellow-700 via-yellow-500 to-yellow-300",
            borde: "border-yellow-300",
            brillo: "bg-white/20",
            texto: "text-slate-950",
            textoSuave: "text-slate-800",
          },
        };

        const propio = liga.slug === LIGA_HISTORICA && colores[equipo.nombre] ? null : estiloDeEquipo(colorDeEquipo(equipos.find((e) => e.nombre === equipo.nombre) ?? { nombre: equipo.nombre }));
        const textoClaro = propio?.texto === "#ffffff";
        // Texto oscuro sobre equipos de color claro (como Espartanos en LIBAVIME).
        const textoOscuro = propio ? !textoClaro : equipo.nombre === "Espartanos";
        const color =
          (!propio && colores[equipo.nombre]) || {
            fondo: "",
            borde: "",
            brillo: "bg-white/15",
            texto: textoClaro ? "text-white" : "text-slate-950",
            textoSuave: textoClaro ? "text-white/80" : "text-slate-800",
          };

        return (
          <div
            key={equipo.nombre}
            className={`
              group relative overflow-hidden
              rounded-[2rem]
              border-2 ${color.borde}
              bg-gradient-to-br ${color.fondo}
              shadow-2xl
              transition-all duration-500
              hover:-translate-y-2
              hover:shadow-2xl
            `}
            style={propio ? { backgroundImage: propio.degradado, borderColor: propio.borde } : undefined}
          >

            {/* BRILLOS DECORATIVOS */}
            <div
              className={`
                absolute -right-16 -top-16
                h-48 w-48 rounded-full
                ${color.brillo}
                blur-2xl
              `}
            />

            <div
              className={`
                absolute -left-20 -bottom-20
                h-56 w-56 rounded-full
                ${color.brillo}
                blur-3xl
              `}
            />

            {/* ENCABEZADO DEL EQUIPO */}
<div className="relative px-5 pt-6 md:px-7 md:pt-7">

  <div className="flex flex-col items-center text-center">

    {/* LOGO GRANDE */}
    <div
      className={`
        relative
        h-24 w-24
        md:h-28 md:w-28
        overflow-hidden
        rounded-3xl
        bg-white
        p-2
        shadow-2xl
        ring-4
        ${
          equipo.nombre === "Gladiadores"
            ? "ring-green-300"
            : equipo.nombre === "Vikingos"
            ? "ring-purple-300"
            : equipo.nombre === "Titanes"
            ? "ring-red-300"
            : "ring-yellow-200"
        }
      `}
    >
      <Image
        src={equipo.logo}
        alt={equipo.nombre}
        fill
        sizes="112px"
        className="object-contain p-2"
      />
    </div>

    {/* NOMBRE DEL EQUIPO */}
    <p
      className={`
        mt-4
        text-xs
        font-black
        uppercase
        tracking-[0.3em]
        ${color.textoSuave}
      `}
    >
      EQUIPO
    </p>

    <h3
      className={`
        mt-1
        text-3xl md:text-4xl
        font-black
        uppercase
        tracking-tight
        ${color.texto}
      `}
    >
      {equipo.nombre}
    </h3>

    {/* LÍNEA DECORATIVA */}
    <div
      className={`
        mt-3
        h-1
        w-20
        rounded-full
        ${
          equipo.nombre === "Gladiadores"
            ? "bg-green-300"
            : equipo.nombre === "Vikingos"
            ? "bg-purple-300"
            : equipo.nombre === "Titanes"
            ? "bg-red-300"
            : "bg-yellow-200"
        }
      `}
    />

    {/* TEXTO */}
    <p
      className={`
        mt-3
        text-xs
        font-black
        uppercase
        tracking-[0.18em]
        ${color.textoSuave}
      `}
    >
      <Star size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />LOS PROTAGONISTAS DE LA JORNADA
    </p>

  </div>

  {/* SEPARADOR */}
  <div
    className={`
      mt-5
      border-t
      ${
        textoOscuro
          ? "border-black/10"
          : "border-white/20"
      }
    `}
  />

</div>

            {/* JUGADORES */}
            <div className="relative grid grid-cols-1 sm:grid-cols-2 gap-4 p-5 md:p-7">

              {equipo.jugadoresDestacados.map(
                (jugador: JugadorDePartido, index: number) => {

                  const fotoJugador =
                    jugador.foto &&
                    (
                      jugador.foto.startsWith("http") ||
                      jugador.foto.startsWith("/")
                    )
                      ? jugador.foto
                      : logoDeLiga;

                  const primero = index === 0;

                  return (
                    <Link
                      key={jugador.id}
                      href={
                        jugador.slug
                          ? ruta(`/jugadores/${jugador.slug}`)
                          : "#"
                      }
                      className="block"
                    >

                      <div
                        className={`
                          relative h-full
                          overflow-hidden
                          rounded-2xl
                          border
                          ${
                            textoOscuro
                              ? "border-black/10 bg-black/10"
                              : "border-white/20 bg-black/20"
                          }
                          backdrop-blur-sm
                          p-4
                          transition-all duration-300
                          hover:scale-[1.03]
                          hover:bg-black/30
                        `}
                      >

                        {/* MEDALLA */}
                        <div className="absolute left-3 top-3 z-20">

                          <div
                            className={`
                              flex h-9 w-9
                              items-center justify-center
                              rounded-full
                              text-lg
                              shadow-xl
                              ${
                                primero
                                  ? "bg-yellow-400"
                                  : "bg-slate-200"
                              }
                            `}
                          >
                            {primero ? "🥇" : "🥈"}
                          </div>

                        </div>

                        {/* FOTO */}
                        <div className="flex justify-center pt-2">

                          <div
                          className={`
                          relative
                          h-36 w-36
                          md:h-44 md:w-44
                          overflow-hidden
                          rounded-full
                           border-4
                              ${
                                primero
                                  ? "border-yellow-300"
                                  : "border-white/70"
                              }
                              bg-white/20
                              shadow-2xl
                              transition-transform
                              duration-500
                              group-hover:scale-105
                            `}
                          >

                            <Image
  src={fotoJugador}
  unoptimized
  alt={
    jugador.nombre ||
    `Jugador ${nombreLiga}`
  }
  fill
  sizes="192px"
  className={`
    object-cover
    transition-transform
    duration-500
    ${
      primero
        ? "scale-[1.38] object-[center_38%]"
        : "scale-[1.32] object-[center_38%]"
    }
  `}
/>

                          </div>

                        </div>

                        {/* INFORMACIÓN */}
<div className="mt-5 text-center">

  {/* NOMBRE DEL JUGADOR */}
  <h4
    className={`
      text-lg md:text-xl
      font-black
      leading-tight
      ${color.texto}
    `}
  >
    {jugador.nombre}
  </h4>

  {/* JUGADOR DESTACADO - APARECE EN LOS DOS */}
  <p
    className={`
      mt-2
      inline-flex
      items-center
      justify-center
      rounded-full
      px-4 py-1.5
      text-xs
      font-black
      uppercase
      tracking-wider
      shadow-md
      ${
        textoOscuro
          ? "bg-yellow-300 text-yellow-950"
          : "bg-yellow-400 text-slate-950"
      }
    `}
  >
    <Star size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />JUGADOR DESTACADO
  </p>

  {/* ESTADÍSTICAS */}
  <div className="mt-4 grid grid-cols-3 gap-2 md:gap-3">

    {/* PUNTOS */}
    <div
      className={`
        min-w-0
        min-h-[78px]
        rounded-xl
        px-2 py-3 md:px-3
        flex flex-col
        items-center
        justify-center
        ${
          textoOscuro
            ? "bg-white/70"
            : "bg-white/15"
        }
      `}
    >
      <p
        className={`
          text-xs
          font-black
          tracking-wide
          ${
            textoOscuro
              ? "text-liga"
              : "text-arena-tenue"
          }
        `}
      >
        PTS
      </p>

      <p
        className={`
          mt-1
          text-xl md:text-2xl
          font-black
          leading-none
          whitespace-nowrap
          ${
            textoOscuro
              ? "text-tinta"
              : "text-white"
          }
        `}
      >
        {Number(jugador.puntosPartido || 0)}
      </p>
    </div>

    {/* REBOTES */}
    <div
      className={`
        min-w-0
        min-h-[78px]
        rounded-xl
        px-2 py-3 md:px-3
        flex flex-col
        items-center
        justify-center
        ${
          textoOscuro
            ? "bg-white/70"
            : "bg-white/15"
        }
      `}
    >
      <p
        className={`
          text-xs
          font-black
          tracking-wide
          ${
            textoOscuro
              ? "text-green-700"
              : "text-green-200"
          }
        `}
      >
        REB
      </p>

      <p
        className={`
          mt-1
          text-xl md:text-2xl
          font-black
          leading-none
          whitespace-nowrap
          ${
            textoOscuro
              ? "text-green-950"
              : "text-white"
          }
        `}
      >
        {Number(jugador.rebotesPartido || 0)}
      </p>
    </div>

    {/* ASISTENCIAS */}
    <div
      className={`
        min-w-0
        min-h-[78px]
        rounded-xl
        px-2 py-3 md:px-3
        flex flex-col
        items-center
        justify-center
        ${
          textoOscuro
            ? "bg-white/70"
            : "bg-white/15"
        }
      `}
    >
      <p
        className={`
          text-xs
          font-black
          tracking-wide
          ${
            textoOscuro
              ? "text-orange-700"
              : "text-orange-200"
          }
        `}
      >
        AST
      </p>

      <p
        className={`
          mt-1
          text-xl md:text-2xl
          font-black
          leading-none
          whitespace-nowrap
          ${
            textoOscuro
              ? "text-orange-950"
              : "text-white"
          }
        `}
      >
        {Number(jugador.asistenciasPartido || 0)}
      </p>
    </div>

  </div>

</div>

                      </div>

                    </Link>
                  );
                }
              )}

            </div>

            {/* PIE DEL EQUIPO */}
            <div
              className={`
                relative px-5 pb-5 md:px-7 md:pb-7
                text-center
              `}
            >

              <p
                className={`
                  text-xs
                  font-black uppercase
                  tracking-[0.18em]
                  ${color.textoSuave}
                `}
              >
                <CircleDot size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />LOS PROTAGONISTAS DE LA JORNADA
              </p>

            </div>

          </div>
        );
      })}

    </div>

    <p className="mt-5 text-center text-xs font-medium text-tenue">
      Estadísticas actualizadas automáticamente según los partidos registrados.
    </p>

  </div>
</section>

<div id="proximos-partidos" className="bg-superficie border border-linea p-6 rounded-xl mt-6">
  <h2 className="text-xl md:text-2xl font-extrabold text-tinta mb-6">
    <CalendarDays size={22} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />Próximos Partidos
  </h2>

  <div className="space-y-4">

    {partidosActuales
      .filter(
        (partido) =>
          partido.estado !== "Finalizado" ||
          partido.puntosLocal === null ||
          partido.puntosVisitante === null
      )
      .slice(0, 3)
      .map((partido, index) => (
        <div
          key={index}
          className="bg-fondo border-l-8 border-liga rounded-2xl p-5 md:p-6 shadow hover:shadow-lg transition"
        >
          <div className="flex flex-col md:flex-row justify-between items-center gap-4">

            <div className="flex items-center gap-3 md:gap-4 min-w-0">

              <div className="flex items-center justify-center bg-superficie rounded-2xl p-2 shadow-sm border border-linea">
              <Image
                src={
                  equipos.find(
                    (e) => e.nombre === partido.local
                  )?.logo || "/logo.png"
                }
                alt={partido.local}
                width={112}
                height={112}
                className="w-24 h-24 md:w-28 md:h-28 object-contain"
              />
              </div>

              <p className="font-bold text-base md:text-xl text-center">
                {partido.local}
              </p>

            </div>

            <div className="flex flex-col items-center">

              <span className="text-xs font-bold text-tenue">
                {nombreLiga}
              </span>

              <span className="text-2xl font-black text-liga">
                VS
              </span>

            </div>

            <div className="flex items-center gap-3 md:gap-4 min-w-0">

              <p className="font-bold text-base md:text-xl text-center">
                {partido.visitante}
              </p>

              <Image
                src={
                  equipos.find(
                    (e) => e.nombre === partido.visitante
                  )?.logo || "/logo.png"
                }
                alt={partido.visitante}
                width={112}
                height={112}
                className="w-24 h-24 md:w-28 md:h-28 object-contain"
              />

            </div>

          </div>

          <div className="mt-4 text-center">
            <span className="bg-liga-suave text-liga px-4 py-2 rounded-full font-bold">
              <CalendarDays size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />{partido.fecha}
            </span>
          </div>

        </div>
      ))}

  </div>
</div>

<div className="mt-10">
  <h2 className="text-xl md:text-2xl font-extrabold text-center text-tinta mb-8">
    <Trophy size={22} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />LÍDERES DE LA LIGA
  </h2>

  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

    {/* TOP 3 PUNTOS */}
    <div className="bg-red-50 p-6 rounded-2xl shadow-lg">
      <h2 className="text-xl font-black text-center mb-5">
        <CircleDot size={22} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />TOP 3 PUNTOS
      </h2>

      <div className="space-y-3">
        {lideresPuntos.map((jugador, index) => (
          <Link
            key={jugador.slug}
            href={ruta(`/jugadores/${jugador.slug}`)}
            className="block"
          >
            <div className="bg-white p-3 rounded-xl shadow grid grid-cols-[auto_auto_1fr_auto] items-center gap-3">

              <div className="text-xl">
                {index === 0 ? "🥇" : index === 1 ? "🥈" : "🥉"}
              </div>

              <div className="relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-full border-4 border-red-500 bg-white shadow-lg">
  <Image
    src={obtenerFotoJugador(jugador)}
    unoptimized
    alt={jugador.nombre}
    fill
    sizes="72px"
    className="object-cover object-[center_38%] scale-[1.45]"
  />
</div>

              <div className="min-w-0 text-center">
                <p className="font-bold text-center leading-tight">{jugador.nombre}</p>
                <p className="text-sm text-tenue text-center">
                  {jugador.equipo}
                </p>
              </div>

              <p className="text-red-700 font-black">
                {jugador.puntosTotales} PTS
              </p>

            </div>
          </Link>
        ))}
      </div>
    </div>

    {/* TOP 3 REBOTES */}
    <div className="bg-purple-50 p-6 rounded-2xl shadow-lg">
      <h2 className="text-xl font-black text-center mb-5">
        <Dumbbell size={22} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />TOP 3 REBOTES
      </h2>

      <div className="space-y-3">
        {lideresRebotes.map((jugador, index) => (
          <Link
            key={jugador.slug}
            href={ruta(`/jugadores/${jugador.slug}`)}
            className="block"
          >
            <div className="bg-white p-3 rounded-xl shadow grid grid-cols-[auto_auto_1fr_auto] items-center gap-3">

              <div className="text-xl">
                {index === 0 ? "🥇" : index === 1 ? "🥈" : "🥉"}
              </div>

             <div className="relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-full border-4 border-purple-500 bg-white shadow-lg">
  <Image
    src={obtenerFotoJugador(jugador)}
    unoptimized
    alt={jugador.nombre}
    fill
    sizes="72px"
    className="object-cover object-[center_38%] scale-[1.45]"
  />
</div>

              <div className="min-w-0 text-center">
                <p className="font-bold text-center leading-tight">{jugador.nombre}</p>
                <p className="text-sm text-tenue text-center">
                  {jugador.equipo}
                </p>
              </div>

              <p className="text-purple-700 font-black">
                {jugador.rebotesTotales} REB
              </p>

            </div>
          </Link>
        ))}
      </div>
    </div>

    {/* TOP 3 ASISTENCIAS */}
    <div className="bg-yellow-50 p-6 rounded-2xl shadow-lg">
      <h2 className="text-xl font-black text-center mb-5">
        <Target size={22} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />TOP 3 ASISTENCIAS
      </h2>

      <div className="space-y-3">
        {lideresAsistencias.map((jugador, index) => (
          <Link
            key={jugador.slug}
            href={ruta(`/jugadores/${jugador.slug}`)}
            className="block"
          >
            <div className="bg-white p-3 rounded-xl shadow grid grid-cols-[auto_auto_1fr_auto] items-center gap-3">

              <div className="text-xl">
                {index === 0 ? "🥇" : index === 1 ? "🥈" : "🥉"}
              </div>

              <div className="relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-full border-4 border-yellow-500 bg-white shadow-lg">
  <Image
    src={obtenerFotoJugador(jugador)}
    unoptimized
    alt={jugador.nombre}
    fill
    sizes="72px"
    className="object-cover object-[center_38%] scale-[1.45]"
  />
</div>

              <div className="min-w-0 text-center">
                <p className="font-bold text-center leading-tight">{jugador.nombre}</p>
                <p className="text-sm text-tenue text-center">
                  {jugador.equipo}
                </p>
              </div>

              <p className="text-yellow-700 font-black">
                {jugador.asistenciasTotales} AST
              </p>

            </div>
          </Link>
        ))}
      </div>
    </div>

  </div>
</div>
</div>

<GaleriaDisenos />

<footer className="mt-12 border-t border-linea-fuerte pt-6 pb-8 text-center">
  <div className="mx-auto flex max-w-3xl flex-col items-center px-4">

    <p className="flex items-center justify-center gap-2 text-lg font-black tracking-wide text-tinta sm:text-xl">
      <CircleDot size={24} aria-hidden="true" />
      <span>{nombreLiga}</span>
    </p>

    <p className="mt-3 max-w-2xl text-center text-sm font-medium leading-relaxed text-tenue sm:text-base">
      © {temporada} {nombreLiga} · Diseñado y desarrollado por{" "}
      <span className="font-black text-liga">
        {autorLiga(liga.slug)}
      </span>
    </p>

    <p className="mt-2 text-center text-xs font-medium text-tenue sm:text-sm">
      Creado para {nombreLiga}
    </p>

    {/* REDES SOCIALES */}
    <div className="mt-5 flex items-center justify-center gap-4">

      {/* INSTAGRAM */}
      {config.redes?.instagram && (
      <a
        href={config.redes.instagram}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Instagram de ${nombreLiga}`}
        className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600 text-white shadow-md transition hover:scale-110"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
          <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
        </svg>
      </a>
      )}

      {/* YOUTUBE */}
      {config.redes?.youtube && (
      <a
        href={config.redes.youtube}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`YouTube de ${nombreLiga}`}
        className="flex h-11 w-11 items-center justify-center rounded-full bg-red-600 text-white shadow-md transition hover:scale-110"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="currentColor"
        >
          <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8ZM9.6 15.5v-7l6.2 3.5-6.2 3.5Z" />
        </svg>
      </a>
      )}

    </div>

  </div>
</footer>

</main>

</>
);
}
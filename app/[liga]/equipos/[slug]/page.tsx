import type { Metadata } from "next";
import { supabase } from "@/lib/supabase";
import { notFound } from "next/navigation";
import { obtenerLiga } from "@/lib/liga-servidor";
import { autorLiga, colorDeEquipo, estiloDeEquipo, LIGA_HISTORICA, LOGO_POR_DEFECTO, logoLiga, nombreCortoLiga, rutaLiga, temporadaLiga, type EquipoLiga, idTemporada, resolverTemporada, temporadaActivaDe, esTemporadaAnterior } from "@/lib/liga";
import { imagenCompartirLiga } from "@/lib/dominio";
import Navbar from "@/app/components/Navbar";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { BarChart3, Crosshair, Dumbbell, Flag, Target, CalendarDays, CircleDot, TrendingUp, Trophy, User } from "lucide-react";
import { traerTodo } from "@/lib/paginar";
import { jugoConEquipo } from "@/lib/equipo-partido";
import { equiposDeTemporada, plantillaDeTemporada } from "@/lib/equipo-temporada";
import type { EstadisticaJugadorVistaBD, EstadisticaPartidoBD, JugadorBD, PartidoBD } from "@/lib/tipos-db";

type JugadorFila = Pick<JugadorBD, "id" | "numero" | "posicion" | "equipo" | "foto"> & {
  nombre: string;
  slug: string;
  activo?: boolean;
};

type EstadisticaVistaFila = Pick<EstadisticaJugadorVistaBD, "jugador_id" | "ppg" | "rpg" | "apg" | "partidos_jugados">;

type EstadisticaPartidoFila = Pick<
  EstadisticaPartidoBD,
  "jugador_id" | "partido_id" | "puntos" | "rebotes" | "asistencias" | "faltas" | "tiros_encestados" | "tiros_fallados" | "estado" | "equipo"
>;

// Los alias `local`, `visitante`, `puntosLocal`, `puntosVisitante` no existen en BD:
// el código los lee solo como alternativa defensiva.
type PartidoFila = Pick<
  PartidoBD,
  "id" | "equipo_local" | "equipo_visitante" | "puntos_local" | "puntos_visitante" | "estado"
> & {
  local?: string | null;
  visitante?: string | null;
  puntosLocal?: number | null;
  puntosVisitante?: number | null;
};

type Jugador = {
  id: number;
  nombre: string;
  slug: string;
  numero: number | null;
  posicion: string | null;
  equipo: string | null;
  foto: string | null;
  activo: boolean;
  ppg: number;
  rpg: number;
  apg: number;
  partidos_jugados: number;
};

type Equipo = {
  nombre: string;
  slug: string;
  logo: string;
};

const ESTILOS: Record<
  string,
  {
    fondo: string;
    fondoClaro: string;
    texto: string;
    acento: string;
    borde: string;
  }
> = {
  /* 🟢 GLADIADORES */
  Gladiadores: {
    fondo:
      "from-green-600 via-green-700 to-green-950",
    fondoClaro: "#DCFCE7",
    texto: "#FFFFFF",
    acento: "#166534",
    borde: "#22C55E",
  },

  /* 🟣 VIKINGOS */
  Vikingos: {
    fondo:
      "from-purple-600 via-purple-700 to-purple-950",
    fondoClaro: "#F3E8FF",
    texto: "#FFFFFF",
    acento: "#7E22CE",
    borde: "#A855F7",
  },

  /* 🔴 TITANES */
  Titanes: {
    fondo:
      "from-red-600 via-red-700 to-red-950",
    fondoClaro: "#FEE2E2",
    texto: "#FFFFFF",
    acento: "#B91C1C",
    borde: "#EF4444",
  },

  /* 🟡 ESPARTANOS */
  Espartanos: {
    fondo:
      "from-yellow-400 via-yellow-500 to-amber-600",
    fondoClaro: "#FEF3C7",
    texto: "#111827",
    acento: "#A16207",
    borde: "#EAB308",
  },
};

function normalizarEquipo(
  valor: string | null | undefined
) {
  return String(valor ?? "")
    .trim()
    .toLowerCase();
}

function obtenerEstilo(nombreEquipo: string, equipo: EquipoLiga | undefined, historica: boolean) {
  // LIBAVIME conserva sus estilos; los equipos de las demás ligas usan su color.
  if (historica && ESTILOS[nombreEquipo]) return { ...ESTILOS[nombreEquipo], degradado: null as string | null };
  const e = estiloDeEquipo(colorDeEquipo(equipo ?? { nombre: nombreEquipo }));
  return {
    fondo: "",
    fondoClaro: e.suave,
    texto: e.texto === "#ffffff" ? "#FFFFFF" : "#111827",
    acento: e.oscuro,
    borde: e.color,
    degradado: e.degradado as string | null,
  };
}

function obtenerFoto(
  foto: string | null | undefined
) {
  if (
    foto &&
    (foto.startsWith("/") ||
      foto.startsWith("http://") ||
      foto.startsWith("https://"))
  ) {
    return foto;
  }

  return LOGO_POR_DEFECTO;
}


export async function generateMetadata({
  params,
}: {
  params: Promise<{ liga: string; slug: string }>;
}): Promise<Metadata> {
  const { liga: slugLiga, slug } = await params;
  const datos = await obtenerLiga(slugLiga);
  const equipo = datos?.equipos.find((e) => e.slug === slug);
  return datos && equipo
    ? metadatosCompartir(equipo.nombre, nombreCortoLiga(datos.liga), `Plantilla, estadísticas y resultados de ${equipo.nombre}.`, datos.liga.slug)
    : {};
}

/** Metadatos para compartir: título con la liga y descripción propia. */
function metadatosCompartir(titulo: string, ligaNombre: string, descripcion: string, slugLiga: string): Metadata {
  const completo = `${titulo} · ${ligaNombre}`;
  // Al definir openGraph aquí se pierde la imagen del layout: se agrega la de la liga.
  const imagen = imagenCompartirLiga(slugLiga);
  return {
    title: { absolute: completo },
    description: descripcion,
    openGraph: { title: completo, description: descripcion, siteName: "5Pro Sport", locale: "es_DO", type: "website", images: [imagen] },
    twitter: { card: "summary_large_image", title: completo, description: descripcion, images: [imagen] },
  };
}


export default async function EquipoPage({
  params,
  searchParams,
}: {
  params: Promise<{ liga: string; slug: string }>;
  searchParams: Promise<{ partido?: string; temporada?: string }>;
}) {
  const { slug, liga: slugLiga } = await params;
  const datosLiga = await obtenerLiga(slugLiga);
  if (!datosLiga) notFound();
  const { liga, equipos } = datosLiga;
  // Temporada que se está viendo (?temporada= o la activa).
  const temporadaVista = resolverTemporada(datosLiga.temporadas, (await searchParams).temporada);
  const temporadaId = idTemporada(temporadaVista);
  const enlaceTemporada =
    temporadaVista && temporadaVista.id !== temporadaActivaDe(datosLiga.temporadas)?.id ? temporadaVista.id : null;
  const ruta = (r: string) => rutaLiga(liga.slug, r, enlaceTemporada);
  const nombreLiga = nombreCortoLiga(liga);
  const temporada = enlaceTemporada && temporadaVista
    ? temporadaVista.nombre.replace(/^temporada\s+/i, "").trim() || temporadaVista.nombre
    : temporadaLiga(liga);
  void ruta; void nombreLiga; void temporada; void equipos;
  const { partido: partidoSeleccionadoParam } = await searchParams;

  const equipoData = (
    equipos as Equipo[]
  ).find((equipo) => equipo.slug === slug);

  if (!equipoData) {
    return (
      <>
        <Navbar />

        <main className="min-h-screen bg-fondo px-4 py-6 md:py-10">
          <div className="max-w-xl mx-auto bg-superficie border border-linea rounded-xl p-10 text-center">
            <h1 className="text-3xl font-extrabold text-tinta">
              Equipo no encontrado
            </h1>

            <p className="text-tenue mt-3">
              No pudimos encontrar el equipo solicitado.
            </p>

            <Link
              href={ruta("/equipos")}
              className="inline-flex min-h-11 items-center mt-7 bg-liga text-liga-texto px-6 py-3 rounded-lg font-bold hover:brightness-110 transition"
            >
              ← Volver a equipos
            </Link>
          </div>
        </main>
      </>
    );
  }

  const nombreEquipo = equipoData.nombre;

  const estilo = obtenerEstilo(
    nombreEquipo,
    equipos.find((e) => e.slug === slug),
    liga.slug === LIGA_HISTORICA
  );

  /* =========================================
     ESTADÍSTICAS
  ========================================== */

  const {
    data: estadisticasData,
    error: estadisticasError,
  } = await supabase
    .from("estadisticas_jugadores")
    .select(
      "jugador_id, ppg, rpg, apg, partidos_jugados"
    )
      .eq("temporada_id", temporadaId)
      .eq("liga_id", liga.id);

  /* =========================================
     BOXSCORE / ESTADÍSTICAS POR PARTIDO
  ========================================== */

  const {
    data: estadisticasPartidoData,
    error: estadisticasPartidoError,
  } = await traerTodo((desde, hasta) => supabase
    .from("estadisticas_partido")
    .select("jugador_id, partido_id, puntos, rebotes, asistencias, faltas, tiros_encestados, tiros_fallados, estado, equipo")
      .eq("temporada_id", temporadaId)
      .eq("liga_id", liga.id)
    .order("id")
    .range(desde, hasta));

  /* =========================================
     PARTIDOS
  ========================================== */

  const {
    data: partidosData,
    error: partidosError,
  } = await traerTodo((desde, hasta) => supabase
    .from("partidos")
    .select(
      "id, fecha, equipo_local, equipo_visitante, puntos_local, puntos_visitante, estado"
    )
      .eq("temporada_id", temporadaId)
      .eq("liga_id", liga.id)
    .eq("estado", "Finalizado")
    .order("id")
    .range(desde, hasta));

  /* =========================================
     JUGADORES
     Temporada activa: la plantilla actual. Temporada anterior: quienes
     terminaron esa temporada en este equipo.
  ========================================== */

  const equiposTemporada = esTemporadaAnterior(datosLiga.temporadas, temporadaId)
    ? equiposDeTemporada(estadisticasPartidoData ?? [], partidosData ?? [])
    : null;
  const consultaJugadores = supabase
    .from("jugadores")
    .select(
      "id, nombre, slug, numero, posicion, equipo, foto, activo"
    )
    .eq("liga_id", liga.id);

  const {
    data: jugadoresActuales,
    error: jugadoresError,
  } = equiposTemporada?.size
    ? await consultaJugadores.in(
        "id",
        [...equiposTemporada]
          .filter(([, equipo]) => normalizarEquipo(equipo) === normalizarEquipo(nombreEquipo))
          .map(([id]) => id)
      )
    : await consultaJugadores.ilike("equipo", nombreEquipo);
  const jugadoresData = plantillaDeTemporada<JugadorFila>(jugadoresActuales ?? [], equiposTemporada);

  if (jugadoresError) {
    console.error(
      "Error cargando jugadores:",
      jugadoresError
    );
  }

  if (estadisticasError) {
    console.error(
      "Error cargando estadísticas:",
      estadisticasError
    );
  }

  if (estadisticasPartidoError) {
    console.error(
      "Error cargando estadísticas por partido:",
      estadisticasPartidoError
    );
  }

  if (partidosError) {
    console.error(
      "Error cargando partidos:",
      partidosError
    );
  }

  /* =========================================
     MAPA DE ESTADÍSTICAS
  ========================================== */

  const estadisticasPorJugador =
    new Map<string, EstadisticaVistaFila>(
      (estadisticasData ?? []).map(
        (estadistica: EstadisticaVistaFila) => [
          String(estadistica.jugador_id),
          estadistica,
        ]
      )
    );

  /* =========================================
     ESTADÍSTICAS ACUMULADAS POR JUGADOR
     (para ordenar las tarjetas de la plantilla)
  ========================================== */

  const estadisticasAcumuladasPorJugador =
    new Map<number, { puntos: number; rebotes: number; asistencias: number }>();

  (estadisticasPartidoData ?? []).forEach((estadistica: EstadisticaPartidoFila) => {
    const jugadorId = Number(estadistica.jugador_id);

    if (!jugadorId) return;

    const actual =
      estadisticasAcumuladasPorJugador.get(jugadorId) ?? {
        puntos: 0,
        rebotes: 0,
        asistencias: 0,
      };

    actual.puntos += Number(estadistica.puntos) || 0;
    actual.rebotes += Number(estadistica.rebotes) || 0;
    actual.asistencias += Number(estadistica.asistencias) || 0;

    estadisticasAcumuladasPorJugador.set(jugadorId, actual);
  });

  /* =========================================
     CONSTRUIR JUGADORES
  ========================================== */

  const construirJugador = (jugador: JugadorFila): Jugador => {
      const estadistica =
        estadisticasPorJugador.get(
          String(jugador.id)
        );

      return {
        id: jugador.id,
        nombre: jugador.nombre,
        slug: jugador.slug,
        numero:
          jugador.numero === null ||
          jugador.numero === undefined
            ? null
            : Number(jugador.numero),
        posicion: jugador.posicion ?? null,
        equipo:
          jugador.equipo ?? nombreEquipo,
        foto: jugador.foto ?? null,
        activo: jugador.activo !== false,
        ppg: Number(estadistica?.ppg) || 0,
        rpg: Number(estadistica?.rpg) || 0,
        apg: Number(estadistica?.apg) || 0,
        partidos_jugados:
          Number(
            estadistica?.partidos_jugados
          ) || 0,
      };
  };

  const jugadores: Jugador[] = jugadoresData
    .map(construirJugador)
    .sort((a, b) => {
      const statsA =
        estadisticasAcumuladasPorJugador.get(Number(a.id)) ?? {
          puntos: 0,
          rebotes: 0,
          asistencias: 0,
        };

      const statsB =
        estadisticasAcumuladasPorJugador.get(Number(b.id)) ?? {
          puntos: 0,
          rebotes: 0,
          asistencias: 0,
        };

      // Ranking de plantilla: mayor cantidad de puntos acumulados primero.
      if (statsB.puntos !== statsA.puntos) {
        return statsB.puntos - statsA.puntos;
      }

      // Desempates: rebotes acumulados, asistencias acumuladas y nombre.
      if (statsB.rebotes !== statsA.rebotes) {
        return statsB.rebotes - statsA.rebotes;
      }

      if (statsB.asistencias !== statsA.asistencias) {
        return statsB.asistencias - statsA.asistencias;
      }

      return a.nombre.localeCompare(b.nombre);
    });

  // Plantilla pública: solo activos. Estadísticas y box score usan a todos.
  const plantilla = jugadores.filter((j) => j.activo);

  /* =========================================
     PARTIDOS DEL EQUIPO + BOXSCORE POR PARTIDO
  ========================================== */

  const nombreEquipoNormalizado =
    normalizarEquipo(nombreEquipo);

  const partidosEquipo = (partidosData ?? [])
    .filter((partido: PartidoFila) => {
      const local = normalizarEquipo(
        partido.equipo_local ?? partido.local
      );

      const visitante = normalizarEquipo(
        partido.equipo_visitante ?? partido.visitante
      );

      return (
        local === nombreEquipoNormalizado ||
        visitante === nombreEquipoNormalizado
      );
    })
    .sort((a: PartidoFila, b: PartidoFila) => Number(b.id) - Number(a.id));

  const partidoSeleccionado =
    partidosEquipo.find(
      (partido: PartidoFila) =>
        String(partido.id) === String(partidoSeleccionadoParam)
    ) ?? partidosEquipo[0] ?? null;

  const partidoSeleccionadoId = partidoSeleccionado
    ? String(partidoSeleccionado.id)
    : null;

  const estadisticasPartidoSeleccionado =
    (estadisticasPartidoData ?? []).filter(
      (estadistica: EstadisticaPartidoFila) =>
        partidoSeleccionadoId !== null &&
        String(estadistica.partido_id) === partidoSeleccionadoId
    );

  // Cada registro cuenta para el equipo con el que se jugó ese partido, no
  // para la plantilla actual (hubo traspasos).
  const equipoActualPorId = new Map<number, string | null>(
    jugadores.map((j) => [Number(j.id), j.equipo])
  );
  const jugoAqui = (e: EstadisticaPartidoFila) =>
    jugoConEquipo(e, equipoActualPorId.get(Number(e.jugador_id)), nombreEquipo);

  // Ex jugadores que jugaron el partido elegido con este equipo.
  const idsExJugadores = estadisticasPartidoSeleccionado
    .filter((e: EstadisticaPartidoFila) => jugoAqui(e) && !equipoActualPorId.has(Number(e.jugador_id)))
    .map((e: EstadisticaPartidoFila) => Number(e.jugador_id));
  const { data: exJugadoresData, error: exJugadoresError } = idsExJugadores.length
    ? await supabase
        .from("jugadores")
        .select("id, nombre, slug, numero, posicion, equipo, foto, activo")
        .eq("liga_id", liga.id)
        .in("id", idsExJugadores)
    : { data: [], error: null };
  if (exJugadoresError) console.error("Error cargando ex jugadores:", exJugadoresError);

  // Fuera del box score quien jugó ese partido con otro equipo.
  const idsConOtroEquipo = new Set(
    estadisticasPartidoSeleccionado
      .filter((e: EstadisticaPartidoFila) => !jugoAqui(e))
      .map((e: EstadisticaPartidoFila) => Number(e.jugador_id))
  );
  const jugadoresBoxscore = [
    ...jugadores.filter((j) => !idsConOtroEquipo.has(Number(j.id))),
    ...(exJugadoresData ?? []).map(construirJugador),
  ];

  // Estadísticas de cada jugador en el partido elegido (quien no jugó no suma).
  type LineaPartido = {
    puntos: number;
    rebotes: number;
    asistencias: number;
    faltas: number;
    encestados: number;
    intentos: number;
    jugo: boolean;
    estado: string | null;
  };
  const estadisticasDelPartidoPorJugador = new Map<number, LineaPartido>();
  estadisticasPartidoSeleccionado.forEach((estadistica: EstadisticaPartidoFila) => {
    const jugadorId = Number(estadistica.jugador_id);
    if (!jugadorId) return;
    const encestados = Number(estadistica.tiros_encestados) || 0;
    estadisticasDelPartidoPorJugador.set(jugadorId, {
      puntos: Number(estadistica.puntos) || 0,
      rebotes: Number(estadistica.rebotes) || 0,
      asistencias: Number(estadistica.asistencias) || 0,
      faltas: Number(estadistica.faltas) || 0,
      encestados,
      intentos: encestados + (Number(estadistica.tiros_fallados) || 0),
      jugo: estadistica.estado !== "no_jugo" && estadistica.estado !== "lesionado",
      estado: estadistica.estado ?? null,
    });
  });

  const boxscore = jugadoresBoxscore
    .map((jugador) => {
      const e = estadisticasDelPartidoPorJugador.get(jugador.id);
      const jugo = Boolean(e?.jugo);
      return {
        ...jugador,
        jugo,
        estadoPartido: e?.estado ?? null,
        puntosTotales: jugo ? e!.puntos : 0,
        rebotesTotales: jugo ? e!.rebotes : 0,
        asistenciasTotales: jugo ? e!.asistencias : 0,
        faltasPartido: jugo ? e!.faltas : 0,
        encestadosPartido: jugo ? e!.encestados : 0,
        intentosPartido: jugo ? e!.intentos : 0,
        partidosBoxscore: jugo ? 1 : 0,
      };
    })
    .sort(
      (a, b) =>
        Number(b.jugo) - Number(a.jugo) ||
        b.puntosTotales - a.puntosTotales ||
        b.rebotesTotales - a.rebotesTotales ||
        b.asistenciasTotales - a.asistenciasTotales ||
        a.nombre.localeCompare(b.nombre)
    );

  const sumaBox = (campo: "puntosTotales" | "rebotesTotales" | "asistenciasTotales" | "faltasPartido" | "encestadosPartido" | "intentosPartido") =>
    boxscore.reduce((total, j) => total + j[campo], 0);
  const totalPuntosEquipo = sumaBox("puntosTotales");
  const totalRebotesEquipo = sumaBox("rebotesTotales");
  const totalAsistenciasEquipo = sumaBox("asistenciasTotales");
  const totalFaltasEquipo = sumaBox("faltasPartido");
  const totalEncestadosEquipo = sumaBox("encestadosPartido");
  const totalIntentosEquipo = sumaBox("intentosPartido");
  // Tiros y faltas existen desde la planilla nueva: columnas solo si el partido los tiene.
  const partidoConTiros = totalIntentosEquipo > 0;
  const partidoConFaltas = totalFaltasEquipo > 0;
  const porcentaje = (enc: number, int: number) => (int > 0 ? `${Math.round((enc / int) * 100)}%` : "—");

  // Marcador del partido elegido desde el punto de vista del equipo.
  const esLocalSel = partidoSeleccionado
    ? normalizarEquipo(partidoSeleccionado.equipo_local) === nombreEquipoNormalizado
    : false;
  const marcadorPropio = partidoSeleccionado
    ? Number(esLocalSel ? partidoSeleccionado.puntos_local : partidoSeleccionado.puntos_visitante) || 0
    : 0;
  const marcadorRival = partidoSeleccionado
    ? Number(esLocalSel ? partidoSeleccionado.puntos_visitante : partidoSeleccionado.puntos_local) || 0
    : 0;
  const rivalSel = partidoSeleccionado
    ? esLocalSel
      ? partidoSeleccionado.equipo_visitante
      : partidoSeleccionado.equipo_local
    : null;

  // Temporada del equipo: todos sus partidos finalizados.
  const idsPartidosEquipo = new Set(partidosEquipo.map((p: PartidoFila) => String(p.id)));
  const temporadaEquipo = { puntos: 0, rebotes: 0, asistencias: 0, faltas: 0, encestados: 0, intentos: 0, enContra: 0 };
  (estadisticasPartidoData ?? []).forEach((e: EstadisticaPartidoFila) => {
    if (!idsPartidosEquipo.has(String(e.partido_id)) || !jugoAqui(e)) return;
    if (e.estado === "no_jugo" || e.estado === "lesionado") return;
    temporadaEquipo.rebotes += Number(e.rebotes) || 0;
    temporadaEquipo.asistencias += Number(e.asistencias) || 0;
    temporadaEquipo.faltas += Number(e.faltas) || 0;
    temporadaEquipo.encestados += Number(e.tiros_encestados) || 0;
    temporadaEquipo.intentos += (Number(e.tiros_encestados) || 0) + (Number(e.tiros_fallados) || 0);
  });
  partidosEquipo.forEach((p: PartidoFila) => {
    const local = normalizarEquipo(p.equipo_local) === nombreEquipoNormalizado;
    temporadaEquipo.puntos += Number(local ? p.puntos_local : p.puntos_visitante) || 0;
    temporadaEquipo.enContra += Number(local ? p.puntos_visitante : p.puntos_local) || 0;
  });
  const partidosTemporada = partidosEquipo.length;
  // Partidos anotados con la planilla nueva (tienen tiros o faltas): las faltas
  // por partido se promedian solo sobre ellos, no sobre toda la temporada.
  const partidosConRegistro = new Set(
    (estadisticasPartidoData ?? [])
      .filter((e: EstadisticaPartidoFila) => idsPartidosEquipo.has(String(e.partido_id)) && jugoAqui(e))
      .filter((e: EstadisticaPartidoFila) => (Number(e.faltas) || 0) + (Number(e.tiros_encestados) || 0) + (Number(e.tiros_fallados) || 0) > 0)
      .map((e: EstadisticaPartidoFila) => String(e.partido_id))
  ).size;
  const porPartido = (total: number) => (partidosTemporada ? (total / partidosTemporada).toFixed(1) : "0");
  const tarjetasTemporada = [
    { texto: "Puntos a favor", valor: porPartido(temporadaEquipo.puntos), detalle: "por partido", clase: "bg-superficie border-linea text-tinta" },
    { texto: "Puntos en contra", valor: porPartido(temporadaEquipo.enContra), detalle: "por partido", clase: "bg-superficie border-linea text-tinta" },
    { texto: "Rebotes", valor: porPartido(temporadaEquipo.rebotes), detalle: "por partido", clase: "bg-superficie border-linea text-tinta" },
    { texto: "Asistencias", valor: porPartido(temporadaEquipo.asistencias), detalle: "por partido", clase: "bg-superficie border-linea text-tinta" },
    ...(temporadaEquipo.intentos > 0
      ? [{
          texto: "Tiros de campo",
          valor: porcentaje(temporadaEquipo.encestados, temporadaEquipo.intentos),
          detalle: `${temporadaEquipo.encestados}/${temporadaEquipo.intentos}`,
          clase: "bg-superficie border-linea text-tinta",
        }]
      : []),
    ...(temporadaEquipo.faltas > 0
      ? [{
          texto: "Faltas",
          valor: partidosConRegistro ? (temporadaEquipo.faltas / partidosConRegistro).toFixed(1) : "0",
          detalle: `por partido · ${partidosConRegistro} ${partidosConRegistro === 1 ? "partido anotado" : "partidos anotados"}`,
          clase: "bg-superficie border-linea text-tinta",
        }]
      : []),
  ];

  /* =========================================
     RÉCORD DEL EQUIPO
  ========================================== */

  let ganados = 0;
  let perdidos = 0;

  (partidosData ?? []).forEach(
    (partido: PartidoFila) => {
      const local = normalizarEquipo(
        partido.equipo_local ??
          partido.local
      );

      const visitante = normalizarEquipo(
        partido.equipo_visitante ??
          partido.visitante
      );

      const puntosLocal = Number(
        partido.puntos_local ??
          partido.puntosLocal ??
          0
      );

      const puntosVisitante = Number(
        partido.puntos_visitante ??
          partido.puntosVisitante ??
          0
      );

      if (!local || !visitante) {
        return;
      }

      if (
        puntosLocal === 0 &&
        puntosVisitante === 0
      ) {
        return;
      }

      if (local === nombreEquipoNormalizado) {
        if (puntosLocal > puntosVisitante) {
          ganados++;
        } else if (
          puntosLocal < puntosVisitante
        ) {
          perdidos++;
        }
      }

      if (
        visitante === nombreEquipoNormalizado
      ) {
        if (
          puntosVisitante > puntosLocal
        ) {
          ganados++;
        } else if (
          puntosVisitante < puntosLocal
        ) {
          perdidos++;
        }
      }
    }
  );

  const jj = ganados + perdidos;

  const logoEquipo = equipoData.logo;

  return (
    <>
      <Navbar />

      <main className="min-h-screen bg-fondo">
        {/* =====================================
            ENCABEZADO DEL EQUIPO
        ====================================== */}

        <section
          className={`
            relative
            overflow-hidden
            bg-gradient-to-r
            ${estilo.fondo}
            ${estilo.texto === "#111827"
              ? "text-slate-900"
              : "text-white"}
          `}
          style={estilo.degradado ? { backgroundImage: estilo.degradado } : undefined}
        >
          {/* MARCA DE AGUA */}

          <div className="absolute inset-0 pointer-events-none">
            <Image
              src={logoEquipo}
              alt=""
              width={500}
              height={500}
              className="
                absolute
                right-[-80px]
                top-[-100px]
                w-[420px]
                h-[420px]
                object-contain
                opacity-10
              "
            />
          </div>

          {/* CONTENIDO DEL HEADER */}

          <div
            className="
              relative
              max-w-7xl
              mx-auto
              px-5
              md:px-8
              pt-12
              pb-14
              md:pt-16
              md:pb-18
            "
          >
            <div
              className="
                flex
                flex-col
                md:flex-row
                items-center
                gap-8
                md:gap-10
              "
            >
              {/* LOGO */}

              <div className="flex-shrink-0">
                <div
                  className="
                    w-40
                    h-40
                    md:w-52
                    md:h-52
                    flex
                    items-center
                    justify-center
                  "
                >
                  <Image
                    src={logoEquipo}
                    alt={`Logo ${nombreEquipo}`}
                    width={240}
                    height={240}
                    className="
                      max-w-full
                      max-h-full
                      w-auto
                      h-auto
                      object-contain
                      drop-shadow-2xl
                    "
                  />
                </div>
              </div>

              {/* NOMBRE DEL EQUIPO */}

              <div className="flex-1 text-center md:text-left">
                <p className="text-sm md:text-base font-black tracking-[0.3em] uppercase opacity-90">
                  {nombreLiga} {temporada}
                </p>

                <h1 className="text-5xl md:text-7xl font-black uppercase leading-none mt-3 drop-shadow-lg">
                  {nombreEquipo}
                </h1>

                <p className="text-lg md:text-2xl font-bold tracking-[0.18em] mt-5 uppercase">
                  Plantilla de jugadores
                </p>
              </div>

              {/* JJ / G / P */}

              <div
                className="
                  w-full
                  md:w-[340px]
                  bg-black/30
                  backdrop-blur-md
                  border
                  border-white/30
                  rounded-3xl
                  p-6
                  md:p-7
                "
              >
                <div
                  className="
                    grid
                    grid-cols-3
                    divide-x
                    divide-white/30
                    text-center
                  "
                >
                  <div>
                    <p className="text-sm font-bold opacity-80">
                      JJ
                    </p>

                    <p className="text-3xl md:text-4xl font-black mt-1">
                      {jj}
                    </p>
                  </div>

                  <div>
                    <p className="text-sm font-bold opacity-80">
                      G
                    </p>

                    <p className="text-3xl md:text-4xl font-black mt-1">
                      {ganados}
                    </p>
                  </div>

                  <div>
                    <p className="text-sm font-bold opacity-80">
                      P
                    </p>

                    <p className="text-3xl md:text-4xl font-black mt-1">
                      {perdidos}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* =====================================
            BARRA SECUNDARIA
        ====================================== */}

        <div className="bg-superficie border-b border-linea">
          <div className="max-w-7xl mx-auto px-4 md:px-8">
            <div className="flex items-center justify-center gap-2 md:gap-10 py-3 overflow-x-auto">
              <div className="flex items-center gap-2 bg-liga text-liga-texto rounded-lg px-5 py-3 font-bold whitespace-nowrap">
                <CircleDot size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />
                <span>Plantilla</span>
              </div>

              <Link
                href={ruta("/estadisticas")}
                className="flex items-center gap-2 px-4 py-3 font-semibold text-tenue hover:text-liga whitespace-nowrap transition"
              >
                <BarChart3 size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />
                <span>Estadísticas</span>
              </Link>

              <Link
                href={ruta("/calendario")}
                className="flex items-center gap-2 px-4 py-3 font-semibold text-tenue hover:text-liga whitespace-nowrap transition"
              >
                <CalendarDays size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />
                <span>Partidos</span>
              </Link>

              <Link
                href={ruta("/resultados")}
                className="flex items-center gap-2 px-4 py-3 font-semibold text-tenue hover:text-liga whitespace-nowrap transition"
              >
                <Trophy size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />
                <span>Resultados</span>
              </Link>

              <Link
                href={ruta("/jugadores")}
                className="flex items-center gap-2 px-4 py-3 font-semibold text-tenue hover:text-liga whitespace-nowrap transition"
              >
                <User size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />
                <span>Jugadores</span>
              </Link>
            </div>
          </div>
        </div>

        {/* =====================================
            CONTENIDO
        ====================================== */}

        <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 md:py-10">
          {/* =====================================
              SELECTOR DE PARTIDO
          ====================================== */}

          <section className="mb-8">
            <div className="mb-4">
              <h2 className="text-xl md:text-2xl font-extrabold text-tinta">
                <CircleDot size={22} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />Boxscore por partido
              </h2>
              <p className="text-tenue mt-1">
                Selecciona un partido para ver las estadísticas de ese encuentro desde 0.
              </p>
            </div>

            {partidosEquipo.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {partidosEquipo.map((partido: PartidoFila) => {
                  const esSeleccionado =
                    String(partido.id) === partidoSeleccionadoId;

                  const local = partido.equipo_local ?? partido.local ?? "Local";
                  const visitante = partido.equipo_visitante ?? partido.visitante ?? "Visitante";
                  const puntosLocal = Number(
                    partido.puntos_local ?? partido.puntosLocal ?? 0
                  );
                  const puntosVisitante = Number(
                    partido.puntos_visitante ?? partido.puntosVisitante ?? 0
                  );

                  return (
                    <Link
                      key={partido.id}
                      href={ruta(`/equipos/${slug}?partido=${partido.id}`)}
                      className={`rounded-xl border-2 p-4 transition-colors ${
                        esSeleccionado
                          ? "border-liga bg-liga-suave"
                          : "border-linea bg-superficie hover:border-linea-fuerte"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold text-tenue">
                          Partido #{partido.id}
                        </span>
                        {esSeleccionado && (
                          <span className="rounded-full bg-liga px-3 py-1 text-xs font-bold text-liga-texto">
                            SELECCIONADO
                          </span>
                        )}
                      </div>

                      <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                        <p className="text-sm font-extrabold text-tinta">
                          {local}
                        </p>
                        <span className="text-xs font-bold text-tenue">VS</span>
                        <p className="text-right text-sm font-extrabold text-tinta">
                          {visitante}
                        </p>
                      </div>

                      <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                        <p className="text-2xl font-extrabold text-tinta">
                          {puntosLocal}
                        </p>
                        <span className="text-xs font-bold text-tenue">FINAL</span>
                        <p className="text-right text-2xl font-extrabold text-tinta">
                          {puntosVisitante}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-linea bg-superficie p-6 text-center text-tenue">
                Este equipo todavía no tiene partidos finalizados. El Boxscore comenzará en 0 cuando se registre el primer partido.
              </div>
            )}
          </section>

          {/* =====================================
              TEMPORADA DEL EQUIPO
          ====================================== */}
          <section className="mb-10">
            <div className="mb-5">
              <h2 className="text-xl md:text-2xl font-extrabold text-tinta"><TrendingUp size={22} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />Temporada del equipo</h2>
              <p className="text-tenue mt-1">
                {partidosTemporada} {partidosTemporada === 1 ? "partido finalizado" : "partidos finalizados"} · récord {ganados}-{perdidos}
              </p>
            </div>
            <div className={`grid grid-cols-2 gap-3 md:gap-4 ${tarjetasTemporada.length > 4 ? "md:grid-cols-3 lg:grid-cols-6" : "md:grid-cols-4"}`}>
              {tarjetasTemporada.map((t) => (
                <div key={t.texto} className={`rounded-xl border p-4 text-center ${t.clase}`}>
                  <p className="text-xs font-semibold text-tenue">{t.texto}</p>
                  <p className="mt-1 text-3xl md:text-4xl font-black tabular-nums">{t.valor}</p>
                  <p className="mt-1 text-xs opacity-70">{t.detalle}</p>
                </div>
              ))}
            </div>
          </section>

          {/* =====================================
              RESUMEN DEL PARTIDO ELEGIDO
          ====================================== */}
          <section className="mb-10">
            <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
              <div>
                <h2 className="text-xl md:text-2xl font-extrabold text-tinta"><BarChart3 size={22} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />Estadísticas del partido</h2>
                <p className="text-tenue mt-1">
                  {partidoSeleccionado ? `${esLocalSel ? "vs" : "@"} ${rivalSel ?? "Rival"}` : "Sin partido seleccionado"}
                </p>
              </div>
              {partidoSeleccionado && (
                <Link
                  href={ruta(`/resultados/${partidoSeleccionado.id}`)}
                  className="flex items-center gap-3 self-start rounded-xl bg-liga px-5 py-3 text-liga-texto md:self-auto"
                >
                  <span
                    className={`rounded-lg px-2 py-1 text-sm font-black text-white ${marcadorPropio > marcadorRival ? "bg-exito" : "bg-error"}`}
                  >
                    {marcadorPropio > marcadorRival ? "G" : "P"}
                  </span>
                  <span className="text-3xl font-black tabular-nums">
                    {marcadorPropio} - {marcadorRival}
                  </span>
                  <span className="text-xs font-bold opacity-80">Box score completo →</span>
                </Link>
              )}
            </div>
            <div
              className={`grid grid-cols-2 gap-3 md:gap-4 ${
                3 + (partidoConTiros ? 1 : 0) + (partidoConFaltas ? 1 : 0) > 3 ? "md:grid-cols-5" : "md:grid-cols-3"
              }`}
            >
              {[
                { texto: "Puntos", icono: <CircleDot size={16} aria-hidden="true" />, valor: String(totalPuntosEquipo), clase: "bg-superficie border-linea text-tinta" },
                { texto: "Rebotes", icono: <Dumbbell size={16} aria-hidden="true" />, valor: String(totalRebotesEquipo), clase: "bg-superficie border-linea text-tinta" },
                { texto: "Asistencias", icono: <Target size={16} aria-hidden="true" />, valor: String(totalAsistenciasEquipo), clase: "bg-superficie border-linea text-tinta" },
                ...(partidoConTiros
                  ? [{
                      texto: "Tiros de campo", icono: <Crosshair size={16} aria-hidden="true" />,
                      valor: `${porcentaje(totalEncestadosEquipo, totalIntentosEquipo)}`,
                      detalle: `${totalEncestadosEquipo}/${totalIntentosEquipo}`,
                      clase: "bg-superficie border-linea text-tinta",
                    }]
                  : []),
                ...(partidoConFaltas
                  ? [{ texto: "Faltas", icono: <Flag size={16} aria-hidden="true" />, valor: String(totalFaltasEquipo), clase: "bg-superficie border-linea text-tinta" }]
                  : []),
              ].map((t: { texto: string; icono?: ReactNode; valor: string; detalle?: string; clase: string }) => (
                <div key={t.texto} className={`rounded-xl border p-4 text-center ${t.clase}`}>
                  <p className="text-xs font-semibold text-tenue"><span className="inline-flex items-center justify-center gap-1.5">{t.icono}{t.texto}</span></p>
                  <p className="mt-1 text-3xl md:text-4xl font-black tabular-nums">{t.valor}</p>
                  <p className="mt-1 text-xs opacity-70">{t.detalle ?? "total equipo"}</p>
                </div>
              ))}
            </div>
          </section>

          {/* =====================================
              BOXSCORE DEL PARTIDO
          ====================================== */}
          <section className="mb-10">
            <div className="bg-superficie rounded-xl overflow-hidden border border-linea">
              <div className="flex items-center justify-between gap-4 px-6 py-5 text-white" style={{ backgroundColor: estilo.acento }}>
                <div>
                  <h2 className="text-2xl md:text-3xl font-black"><CircleDot size={22} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />Box score — {nombreEquipo}</h2>
                  <p className="mt-1 opacity-90">De mayor a menor en puntos. Los valores son solo de este partido.</p>
                </div>
                {partidoSeleccionado && (
                  <p className="shrink-0 text-4xl font-black tabular-nums">{marcadorPropio}</p>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full" style={{ minWidth: 420 + (4 + (partidoConTiros ? 2 : 0) + (partidoConFaltas ? 1 : 0)) * 56 }}>
                  <thead>
                    <tr className="border-b border-linea-fuerte text-xs font-semibold text-tenue">
                      <th scope="col" className="px-4 py-3 text-center">#</th>
                      <th scope="col" className="px-5 py-3 text-left">Jugador</th>
                      <th scope="col" className="px-4 py-3 text-right">PTS</th>
                      {partidoConTiros && <th scope="col" className="px-4 py-3 text-right">TC</th>}
                      {partidoConTiros && <th scope="col" className="px-4 py-3 text-right">TC%</th>}
                      <th scope="col" className="px-4 py-3 text-right">REB</th>
                      <th scope="col" className="px-4 py-3 text-right">AST</th>
                      {partidoConFaltas && <th scope="col" className="px-4 py-3 text-right">F</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {boxscore.map((jugador, index) => {
                      const foto = obtenerFoto(jugador.foto);
                      return (
                        <tr key={jugador.id} className={`border-b border-linea ${jugador.jugo ? "" : "text-tenue"}`}>
                          <td className="px-4 py-3 text-center">
                            {jugador.jugo ? (
                              <span
                                className={`inline-flex h-8 w-8 items-center justify-center rounded-full font-black ${
                                  index === 0
                                    ? "bg-yellow-400 text-yellow-950"
                                    : index === 1
                                      ? "bg-linea-fuerte text-tinta"
                                      : index === 2
                                        ? "bg-orange-300 text-orange-950"
                                        : "bg-fondo text-tenue"
                                }`}
                              >
                                {index + 1}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="px-5 py-3">
                            <Link href={ruta(`/jugadores/${jugador.slug}`)} className="flex items-center gap-3 group">
                              <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full border-2 bg-white" style={{ borderColor: estilo.acento }}>
                                <Image
                                  src={foto}
                                  alt={jugador.nombre}
                                  fill
                                  sizes="44px"
                                  className="object-cover"
                                  style={{ transform: "scale(1.25)", transformOrigin: "center center", objectPosition: "50% 40%" }}
                                />
                              </div>
                              <div>
                                <p className={`font-black transition group-hover:text-liga ${jugador.jugo ? "text-tinta" : "text-tenue"}`}>
                                  {jugador.nombre}
                                </p>
                                <p className="text-xs text-tenue">
                                  #{jugador.numero ?? "-"}
                                  {!jugador.jugo && partidoSeleccionado
                                    ? ` · ${jugador.estadoPartido === "lesionado" ? "Lesionado" : "No jugó"}`
                                    : ""}
                                  {jugador.jugo && jugador.faltasPartido >= 5 ? " · Eliminado por faltas" : ""}
                                </p>
                              </div>
                            </Link>
                          </td>
                          {jugador.jugo ? (
                            <>
                              <td className="px-4 py-3 text-right text-lg font-extrabold text-tinta">{jugador.puntosTotales}</td>
                              {partidoConTiros && (
                                <td className="px-4 py-3 text-right font-semibold tabular-nums">
                                  {jugador.encestadosPartido}/{jugador.intentosPartido}
                                </td>
                              )}
                              {partidoConTiros && (
                                <td className="px-4 py-3 text-right font-semibold text-tenue">
                                  {porcentaje(jugador.encestadosPartido, jugador.intentosPartido)}
                                </td>
                              )}
                              <td className="px-4 py-3 text-right text-lg font-extrabold text-tinta">{jugador.rebotesTotales}</td>
                              <td className="px-4 py-3 text-right text-lg font-extrabold text-tinta">{jugador.asistenciasTotales}</td>
                              {partidoConFaltas && (
                                <td className={`px-4 py-3 text-right text-lg font-extrabold ${jugador.faltasPartido >= 5 ? "text-error" : "text-tinta"}`}>
                                  {jugador.faltasPartido}
                                </td>
                              )}
                            </>
                          ) : (
                            <td colSpan={3 + (partidoConTiros ? 2 : 0) + (partidoConFaltas ? 1 : 0)} className="px-4 py-3 text-right">
                              —
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-linea-fuerte bg-liga-suave">
                      <td className="px-4 py-3 text-center font-bold text-tenue">—</td>
                      <td className="px-5 py-3 font-extrabold text-tinta">TOTAL EQUIPO</td>
                      <td className="px-4 py-3 text-right text-xl font-extrabold text-tinta">{totalPuntosEquipo}</td>
                      {partidoConTiros && (
                        <td className="px-4 py-3 text-right font-bold tabular-nums">
                          {totalEncestadosEquipo}/{totalIntentosEquipo}
                        </td>
                      )}
                      {partidoConTiros && (
                        <td className="px-4 py-3 text-right font-bold">{porcentaje(totalEncestadosEquipo, totalIntentosEquipo)}</td>
                      )}
                      <td className="px-4 py-3 text-right text-xl font-extrabold text-tinta">{totalRebotesEquipo}</td>
                      <td className="px-4 py-3 text-right text-xl font-extrabold text-tinta">{totalAsistenciasEquipo}</td>
                      {partidoConFaltas && <td className="px-4 py-3 text-right text-xl font-extrabold text-tinta">{totalFaltasEquipo}</td>}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </section>

          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-7">
            <div>
              <h2 className="text-xl md:text-2xl font-extrabold text-tinta">
                Jugadores ({plantilla.length})
              </h2>

              <p className="text-tenue mt-1">
                Plantilla oficial de{" "}
                {nombreEquipo}
              </p>
            </div>

            <div className="bg-superficie border border-linea rounded-lg px-5 py-3 text-sm font-bold text-tinta">
              Temporada {temporada}
            </div>
          </div>

          {/* =====================================
              PLANTILLA
              4 + 4 + 3
          ====================================== */}

          {plantilla.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 md:gap-6">
              {plantilla.map((jugador) => {
                const foto = obtenerFoto(
                  jugador.foto
                );

                return (
                  <Link
                    key={jugador.id}
                    href={ruta(`/jugadores/${jugador.slug}`)}
                    className="group block"
                  >
                    <article
                      className="
                        relative
                        overflow-hidden
                        rounded-2xl
                        shadow-lg
                        hover:shadow-2xl
                        transition-all
                        duration-300
                        hover:-translate-y-1
                        border
                      "
                      style={{
                        borderColor:
                          estilo.borde,
                        backgroundColor:
                          estilo.fondoClaro,
                      }}
                    >
                      {/* MARCA DE AGUA */}

                      <div className="absolute inset-0 pointer-events-none overflow-hidden">
                        <Image
                          src={logoEquipo}
                          alt=""
                          width={350}
                          height={350}
                          className="
                            absolute
                            right-[-70px]
                            top-[40px]
                            w-[300px]
                            h-[300px]
                            object-contain
                            opacity-[0.10]
                          "
                        />
                      </div>

                      {/* NÚMERO */}

                      <div className="absolute top-3 left-3 z-20 bg-black text-white rounded-xl min-w-[48px] h-[48px] px-2 flex items-center justify-center shadow-lg">
                        <span className="text-xl font-black">
                          {jugador.numero ??
                            "-"}
                        </span>
                      </div>

                      {/* FOTO */}

                      <div className="relative h-[315px] md:h-[335px] overflow-hidden">
                        <Image
                          src={foto}
                          alt={jugador.nombre}
                          fill
                          sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 25vw"
                          className="
                            object-cover
                            object-top
                            scale-[1.08]
                            transition-transform
                            duration-500
                            group-hover:scale-[1.14]
                          "
                        />

                        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                      </div>

                      {/* INFORMACIÓN */}

                      <div className="relative z-10 px-4 pb-4 -mt-10">
                        {/* NOMBRE */}

                        <h3 className="inline-block bg-black/70 backdrop-blur-sm text-xl md:text-[22px] font-black text-white px-3 py-1 rounded-md shadow-lg leading-tight">
                          {jugador.nombre}
                        </h3>

                        {/* POSICIÓN */}

                        <div className="mt-2">
                          <span className="inline-block bg-black/70 backdrop-blur-sm text-white px-3 py-1 rounded-md text-xs md:text-sm font-black uppercase tracking-[0.16em] shadow-lg">
                            {jugador.posicion ||
                              "Jugador"}
                          </span>
                        </div>

                        {/* ESTADÍSTICAS */}

                        <div className="mt-3 rounded-xl overflow-hidden border border-white/30 bg-black/55 backdrop-blur-md">
                          <div className="grid grid-cols-3 divide-x divide-white/30">
                            <div className="text-center py-3">
                              <p className="text-lg md:text-xl font-black text-white">
                                {jugador.ppg.toFixed(
                                  1
                                )}
                              </p>

                              <p className="text-xs font-bold text-white/80 mt-0.5">
                                PTS
                              </p>
                            </div>

                            <div className="text-center py-3">
                              <p className="text-lg md:text-xl font-black text-white">
                                {jugador.rpg.toFixed(
                                  1
                                )}
                              </p>

                              <p className="text-xs font-bold text-white/80 mt-0.5">
                                REB
                              </p>
                            </div>

                            <div className="text-center py-3">
                              <p className="text-lg md:text-xl font-black text-white">
                                {jugador.apg.toFixed(
                                  1
                                )}
                              </p>

                              <p className="text-xs font-bold text-white/80 mt-0.5">
                                AST
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </article>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="bg-superficie border border-linea rounded-xl p-12 text-center">
              <div aria-hidden="true" className="mb-5 flex justify-center">
                <CircleDot size={56} />
              </div>

              <h3 className="text-2xl font-extrabold text-tinta">
                No hay jugadores registrados
              </h3>

              <p className="text-tenue mt-2">
                Este equipo todavía no tiene
                jugadores registrados.
              </p>
            </div>
          )}

          {/* VOLVER */}

          <div className="flex justify-center mt-10">
            <Link
              href={ruta("/equipos")}
              className="inline-flex min-h-11 items-center gap-2 bg-liga text-liga-texto px-6 py-3 rounded-lg font-bold hover:brightness-110 transition"
            >
              ← Volver a equipos
            </Link>
          </div>
        </div>

        {/* =====================================
            FOOTER
        ====================================== */}

        <footer className="bg-arena text-white mt-10">
          <div className="max-w-7xl mx-auto px-5 md:px-8 py-10">
            <div className="flex flex-col md:flex-row items-center justify-between gap-8">
              <div className="flex items-center gap-4">
                <Image
                  src={logoLiga(liga)}
                  alt={nombreLiga}
                  width={70}
                  height={70}
                  className="object-contain"
                />

                <div>
                  <p className="text-2xl font-black">
                    {nombreLiga}
                  </p>

                  <p className="text-cyan-400 font-black">
                    STATS
                  </p>
                </div>
              </div>

              <div className="text-center md:text-right">
                <p className="font-semibold">
                  {liga.nombre}
                </p>

                <p className="text-arena-tenue text-sm mt-1">
                  Estadísticas · Equipos · Jugadores · Partidos
                </p>
              </div>
            </div>

            <div className="border-t border-white/10 mt-8 pt-5 flex flex-col md:flex-row items-center justify-between gap-3 text-sm text-arena-tenue">
              <p>
                © {temporada} {nombreLiga} · Todos los derechos
                reservados.
              </p>

              <p>
               Diseñado y desarrollado por{" "}
               <span className="font-black text-white text-base">
               {autorLiga(liga.slug)}
               </span>
               </p>
            </div>
          </div>
        </footer>
      </main>
    </>
  );
}
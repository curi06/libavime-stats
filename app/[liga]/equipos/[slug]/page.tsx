import type { Metadata } from "next";
import { supabase } from "@/lib/supabase";
import { notFound } from "next/navigation";
import { obtenerLiga } from "@/lib/liga-servidor";
import { autorLiga, LOGO_POR_DEFECTO, logoLiga, nombreCortoLiga, rutaLiga, temporadaLiga, type EquipoLiga, idTemporada, resolverTemporada, temporadaActivaDe } from "@/lib/liga";
import Navbar from "@/app/components/Navbar";
import Image from "next/image";
import Link from "next/link";

type Jugador = {
  id: number;
  nombre: string;
  slug: string;
  numero: number | null;
  posicion: string | null;
  equipo: string | null;
  foto: string | null;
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

function obtenerEstilo(nombreEquipo: string, color?: string | null) {
  // Estilos propios de LIBAVIME; los equipos de otras ligas usan un
  // fondo neutro con el color registrado para el equipo.
  const acento = color?.trim() || "#3B82F6";
  return (
    ESTILOS[nombreEquipo] ?? {
      fondo: "from-slate-700 via-slate-800 to-slate-950",
      fondoClaro: "#F1F5F9",
      texto: "#FFFFFF",
      acento,
      borde: acento,
    }
  );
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
  const imagen = `/${slugLiga}/opengraph-image`;
  return {
    title: { absolute: completo },
    description: descripcion,
    openGraph: { title: completo, description: descripcion, siteName: "Quinteto Pro", locale: "es_DO", type: "website", images: [imagen] },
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

        <main className="min-h-screen bg-slate-100 pt-28 px-4">
          <div className="max-w-xl mx-auto bg-white rounded-3xl shadow-xl p-10 text-center">
            <h1 className="text-3xl font-black text-blue-950">
              Equipo no encontrado
            </h1>

            <p className="text-gray-600 mt-3">
              No pudimos encontrar el equipo solicitado.
            </p>

            <Link
              href={ruta("/equipos")}
              className="inline-block mt-7 bg-blue-950 text-white px-6 py-3 rounded-xl font-bold hover:bg-blue-800 transition"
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
    equipos.find((e) => e.slug === slug)?.color
  );

  /* =========================================
     JUGADORES
  ========================================== */

  const {
    data: jugadoresData,
    error: jugadoresError,
  } = await supabase
    .from("jugadores")
    .select(
      "id, nombre, slug, numero, posicion, equipo, foto"
    )
      .eq("liga_id", liga.id)
    .ilike("equipo", nombreEquipo);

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
  } = await supabase
    .from("estadisticas_partido")
    .select("jugador_id, partido_id, puntos, rebotes, asistencias")
      .eq("temporada_id", temporadaId)
      .eq("liga_id", liga.id);

  /* =========================================
     PARTIDOS
  ========================================== */

  const {
    data: partidosData,
    error: partidosError,
  } = await supabase
    .from("partidos")
    .select(
      "id, equipo_local, equipo_visitante, puntos_local, puntos_visitante, estado"
    )
      .eq("temporada_id", temporadaId)
      .eq("liga_id", liga.id)
    .eq("estado", "Finalizado");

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
    new Map<string, any>(
      (estadisticasData ?? []).map(
        (estadistica: any) => [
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

  (estadisticasPartidoData ?? []).forEach((estadistica: any) => {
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

  const jugadores: Jugador[] = (
    jugadoresData ?? []
  )
    .map((jugador: any) => {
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
        ppg: Number(estadistica?.ppg) || 0,
        rpg: Number(estadistica?.rpg) || 0,
        apg: Number(estadistica?.apg) || 0,
        partidos_jugados:
          Number(
            estadistica?.partidos_jugados
          ) || 0,
      };
    })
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

  /* =========================================
     PARTIDOS DEL EQUIPO + BOXSCORE POR PARTIDO
  ========================================== */

  const nombreEquipoNormalizado =
    normalizarEquipo(nombreEquipo);

  const partidosEquipo = (partidosData ?? [])
    .filter((partido: any) => {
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
    .sort((a: any, b: any) => Number(b.id) - Number(a.id));

  const partidoSeleccionado =
    partidosEquipo.find(
      (partido: any) =>
        String(partido.id) === String(partidoSeleccionadoParam)
    ) ?? partidosEquipo[0] ?? null;

  const partidoSeleccionadoId = partidoSeleccionado
    ? String(partidoSeleccionado.id)
    : null;

  const estadisticasPartidoSeleccionado =
    (estadisticasPartidoData ?? []).filter(
      (estadistica: any) =>
        partidoSeleccionadoId !== null &&
        String(estadistica.partido_id) === partidoSeleccionadoId
    );

  const estadisticasDelPartidoPorJugador =
    new Map<
      number,
      {
        puntos: number;
        rebotes: number;
        asistencias: number;
      }
    >();

  estadisticasPartidoSeleccionado.forEach(
    (estadistica: any) => {
      const jugadorId = Number(estadistica.jugador_id);

      if (!jugadorId) return;

      const actual =
        estadisticasDelPartidoPorJugador.get(jugadorId) ?? {
          puntos: 0,
          rebotes: 0,
          asistencias: 0,
        };

      actual.puntos += Number(estadistica.puntos) || 0;
      actual.rebotes += Number(estadistica.rebotes) || 0;
      actual.asistencias += Number(estadistica.asistencias) || 0;

      estadisticasDelPartidoPorJugador.set(jugadorId, actual);
    }
  );

  const boxscore = jugadores
    .map((jugador) => {
      const estadistica =
        estadisticasDelPartidoPorJugador.get(jugador.id);

      return {
        ...jugador,
        puntosTotales: estadistica?.puntos ?? 0,
        rebotesTotales: estadistica?.rebotes ?? 0,
        asistenciasTotales: estadistica?.asistencias ?? 0,
        partidosBoxscore: estadistica ? 1 : 0,
      };
    })
    .sort((a, b) => {
      if (b.puntosTotales !== a.puntosTotales) {
        return b.puntosTotales - a.puntosTotales;
      }

      if (b.rebotesTotales !== a.rebotesTotales) {
        return b.rebotesTotales - a.rebotesTotales;
      }

      if (b.asistenciasTotales !== a.asistenciasTotales) {
        return b.asistenciasTotales - a.asistenciasTotales;
      }

      return a.nombre.localeCompare(b.nombre);
    });

  const totalPuntosEquipo = boxscore.reduce(
    (total, jugador) => total + jugador.puntosTotales,
    0
  );

  const totalRebotesEquipo = boxscore.reduce(
    (total, jugador) => total + jugador.rebotesTotales,
    0
  );

  const totalAsistenciasEquipo = boxscore.reduce(
    (total, jugador) => total + jugador.asistenciasTotales,
    0
  );

  /* =========================================
     RÉCORD DEL EQUIPO
  ========================================== */

  let ganados = 0;
  let perdidos = 0;

  (partidosData ?? []).forEach(
    (partido: any) => {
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

      <main
        className="
          min-h-screen
          bg-slate-100
          pt-20
          md:pt-24
        "
      >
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

        <div className="bg-white border-b border-slate-200 shadow-sm">
          <div className="max-w-7xl mx-auto px-4 md:px-8">
            <div className="flex items-center justify-center gap-2 md:gap-10 py-3 overflow-x-auto">
              <div className="flex items-center gap-2 bg-blue-950 text-white rounded-xl px-5 py-3 font-bold whitespace-nowrap">
                🏀
                <span>Plantilla</span>
              </div>

              <Link
                href={ruta("/estadisticas")}
                className="flex items-center gap-2 px-4 py-3 font-semibold text-slate-700 hover:text-blue-900 whitespace-nowrap transition"
              >
                📊
                <span>Estadísticas</span>
              </Link>

              <Link
                href={ruta("/calendario")}
                className="flex items-center gap-2 px-4 py-3 font-semibold text-slate-700 hover:text-blue-900 whitespace-nowrap transition"
              >
                📅
                <span>Partidos</span>
              </Link>

              <Link
                href={ruta("/resultados")}
                className="flex items-center gap-2 px-4 py-3 font-semibold text-slate-700 hover:text-blue-900 whitespace-nowrap transition"
              >
                🏆
                <span>Resultados</span>
              </Link>

              <Link
                href={ruta("/jugadores")}
                className="flex items-center gap-2 px-4 py-3 font-semibold text-slate-700 hover:text-blue-900 whitespace-nowrap transition"
              >
                👤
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
              <h2 className="text-2xl md:text-3xl font-black text-blue-950">
                🏀 Boxscore por partido
              </h2>
              <p className="text-gray-500 mt-1">
                Selecciona un partido para ver las estadísticas de ese encuentro desde 0.
              </p>
            </div>

            {partidosEquipo.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {partidosEquipo.map((partido: any) => {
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
                      className={`rounded-2xl border-2 p-4 transition-all shadow-sm hover:-translate-y-0.5 hover:shadow-lg ${
                        esSeleccionado
                          ? "border-blue-700 bg-blue-50 shadow-md"
                          : "border-slate-200 bg-white hover:border-blue-300"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                          Partido #{partido.id}
                        </span>
                        {esSeleccionado && (
                          <span className="rounded-full bg-blue-700 px-3 py-1 text-[11px] font-black text-white">
                            SELECCIONADO
                          </span>
                        )}
                      </div>

                      <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                        <p className="text-sm font-black text-slate-800">
                          {local}
                        </p>
                        <span className="text-xs font-black text-slate-400">VS</span>
                        <p className="text-right text-sm font-black text-slate-800">
                          {visitante}
                        </p>
                      </div>

                      <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                        <p className="text-2xl font-black text-blue-950">
                          {puntosLocal}
                        </p>
                        <span className="text-xs font-bold text-slate-400">FINAL</span>
                        <p className="text-right text-2xl font-black text-blue-950">
                          {puntosVisitante}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-slate-500">
                Este equipo todavía no tiene partidos finalizados. El Boxscore comenzará en 0 cuando se registre el primer partido.
              </div>
            )}
          </section>

          {/* =====================================
              RESUMEN ESTADÍSTICO DEL EQUIPO
          ====================================== */}

          <section className="mb-10">
            <div className="mb-5">
              <h2 className="text-2xl md:text-3xl font-black text-blue-950">
                📊 Estadísticas del equipo
              </h2>
              <p className="text-gray-500 mt-1">
                {partidoSeleccionado
                  ? `Partido #${partidoSeleccionado.id} · ${partidoSeleccionado.equipo_local ?? "Local"} vs ${partidoSeleccionado.equipo_visitante ?? "Visitante"}`
                  : "Sin partido seleccionado"}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-2xl bg-red-50 border border-red-200 p-5 shadow-sm text-center">
                <p className="text-sm font-black uppercase tracking-wider text-red-700">
                  🏀 Puntos
                </p>
                <p className="text-4xl font-black text-red-900 mt-1">
                  {totalPuntosEquipo}
                </p>
                <p className="text-xs text-red-700/70 mt-1">TOTAL EQUIPO</p>
              </div>

              <div className="rounded-2xl bg-purple-50 border border-purple-200 p-5 shadow-sm text-center">
                <p className="text-sm font-black uppercase tracking-wider text-purple-700">
                  💪 Rebotes
                </p>
                <p className="text-4xl font-black text-purple-900 mt-1">
                  {totalRebotesEquipo}
                </p>
                <p className="text-xs text-purple-700/70 mt-1">TOTAL EQUIPO</p>
              </div>

              <div className="rounded-2xl bg-yellow-50 border border-yellow-200 p-5 shadow-sm text-center">
                <p className="text-sm font-black uppercase tracking-wider text-yellow-700">
                  🎯 Asistencias
                </p>
                <p className="text-4xl font-black text-yellow-800 mt-1">
                  {totalAsistenciasEquipo}
                </p>
                <p className="text-xs text-yellow-700/70 mt-1">TOTAL EQUIPO</p>
              </div>
            </div>
          </section>

          {/* =====================================
              BOXSCORE DE TEMPORADA
          ====================================== */}

          <section className="mb-10">
            <div className="bg-white rounded-3xl shadow-xl overflow-hidden border border-slate-200">
              <div
                className="px-6 py-5 text-white"
                style={{ backgroundColor: estilo.acento }}
              >
                <h2 className="text-2xl md:text-3xl font-black">
                  🏀 Boxscore del partido — {nombreEquipo}
                </h2>
                <p className="mt-1 opacity-90">
                  Ranking del partido: mayor a menor en puntos. Los valores se reinician en cada partido.
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px]">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700">
                      <th className="px-4 py-4 text-center font-black">#</th>
                      <th className="px-5 py-4 text-left font-black">Jugador</th>
                      <th className="px-4 py-4 text-center font-black">PJ</th>
                      <th className="px-4 py-4 text-center font-black">PTS</th>
                      <th className="px-4 py-4 text-center font-black">REB</th>
                      <th className="px-4 py-4 text-center font-black">AST</th>
                    </tr>
                  </thead>

                  <tbody>
                    {boxscore.map((jugador, index) => {
                      const foto = obtenerFoto(jugador.foto);

                      return (
                        <tr
                          key={jugador.id}
                          className="border-t border-slate-100 hover:bg-slate-50 transition"
                        >
                          <td className="px-4 py-3 text-center">
                            <span
                              className={`inline-flex h-8 w-8 items-center justify-center rounded-full font-black ${
                                index === 0
                                  ? "bg-yellow-400 text-yellow-950"
                                  : index === 1
                                    ? "bg-slate-300 text-slate-800"
                                    : index === 2
                                      ? "bg-orange-300 text-orange-950"
                                      : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {index + 1}
                            </span>
                          </td>

                          <td className="px-5 py-3">
                            <Link
                              href={ruta(`/jugadores/${jugador.slug}`)}
                              className="flex items-center gap-3 group"
                            >
                              <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full border-2 bg-white" style={{ borderColor: estilo.borde }}>
                                <Image
                                  src={foto}
                                  alt={jugador.nombre}
                                  fill
                                  sizes="44px"
                                  className="object-cover"
                                  style={{
                                    transform: "scale(1.25)",
                                    transformOrigin: "center center",
                                    objectPosition: "50% 40%",
                                  }}
                                />
                              </div>

                              <div>
                                <p className="font-black text-blue-950 group-hover:text-blue-700 transition">
                                  {jugador.nombre}
                                </p>
                                <p className="text-xs text-slate-500">
                                  #{jugador.numero ?? "-"}
                                </p>
                              </div>
                            </Link>
                          </td>

                          <td className="px-4 py-3 text-center font-bold text-slate-700">
                            {jugador.partidosBoxscore}
                          </td>

                          <td className="px-4 py-3 text-center text-lg font-black text-red-700">
                            {jugador.puntosTotales}
                          </td>

                          <td className="px-4 py-3 text-center text-lg font-black text-purple-700">
                            {jugador.rebotesTotales}
                          </td>

                          <td className="px-4 py-3 text-center text-lg font-black text-yellow-700">
                            {jugador.asistenciasTotales}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>

                  <tfoot>
                    <tr className="border-t-2 border-slate-300 bg-slate-50">
                      <td className="px-4 py-4 text-center font-black text-slate-500">
                        —
                      </td>
                      <td className="px-5 py-4 font-black text-blue-950">
                        TOTAL EQUIPO
                      </td>
                      <td className="px-4 py-4 text-center font-black text-slate-700">
                        —
                      </td>
                      <td className="px-4 py-4 text-center text-xl font-black text-red-700">
                        {totalPuntosEquipo}
                      </td>
                      <td className="px-4 py-4 text-center text-xl font-black text-purple-700">
                        {totalRebotesEquipo}
                      </td>
                      <td className="px-4 py-4 text-center text-xl font-black text-yellow-700">
                        {totalAsistenciasEquipo}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </section>

          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-7">
            <div>
              <h2 className="text-3xl md:text-4xl font-black text-blue-950">
                Jugadores ({jugadores.length})
              </h2>

              <p className="text-gray-500 mt-1">
                Plantilla oficial de{" "}
                {nombreEquipo}
              </p>
            </div>

            <div className="bg-white border border-slate-300 rounded-xl px-5 py-3 text-sm font-bold text-slate-700">
              Temporada 2026
            </div>
          </div>

          {/* =====================================
              PLANTILLA
              4 + 4 + 3
          ====================================== */}

          {jugadores.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 md:gap-6">
              {jugadores.map((jugador) => {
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

                              <p className="text-[10px] md:text-xs font-bold text-white/80 mt-0.5">
                                PTS
                              </p>
                            </div>

                            <div className="text-center py-3">
                              <p className="text-lg md:text-xl font-black text-white">
                                {jugador.rpg.toFixed(
                                  1
                                )}
                              </p>

                              <p className="text-[10px] md:text-xs font-bold text-white/80 mt-0.5">
                                REB
                              </p>
                            </div>

                            <div className="text-center py-3">
                              <p className="text-lg md:text-xl font-black text-white">
                                {jugador.apg.toFixed(
                                  1
                                )}
                              </p>

                              <p className="text-[10px] md:text-xs font-bold text-white/80 mt-0.5">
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
            <div className="bg-white rounded-3xl shadow-xl p-12 text-center">
              <div className="text-6xl mb-5">
                🏀
              </div>

              <h3 className="text-2xl font-black text-blue-950">
                No hay jugadores registrados
              </h3>

              <p className="text-gray-500 mt-2">
                Este equipo todavía no tiene
                jugadores registrados.
              </p>
            </div>
          )}

          {/* VOLVER */}

          <div className="flex justify-center mt-10">
            <Link
              href={ruta("/equipos")}
              className="inline-flex items-center gap-2 bg-blue-950 text-white px-6 py-3 rounded-xl font-bold hover:bg-blue-800 transition shadow-lg"
            >
              ← Volver a equipos
            </Link>
          </div>
        </div>

        {/* =====================================
            FOOTER
        ====================================== */}

        <footer className="bg-blue-950 text-white mt-10">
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

                <p className="text-blue-300 text-sm mt-1">
                  Estadísticas · Equipos · Jugadores · Partidos
                </p>
              </div>
            </div>

            <div className="border-t border-white/10 mt-8 pt-5 flex flex-col md:flex-row items-center justify-between gap-3 text-sm text-blue-300">
              <p>
                © {temporada} {nombreLiga} · Todos los derechos
                reservados.
              </p>

              <p>
               Diseñado y desarrollado por{" "}
               <span className="font-black text-grey-900 text-base">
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
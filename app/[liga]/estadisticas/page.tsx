"use client";

import { autorLiga, colorDeEquipo, estiloDeEquipo, LIGA_HISTORICA } from "@/lib/liga";
import Navbar from "@/app/components/Navbar";
import Image from "next/image";
import Link from "next/link";
import { BarChart3, CalendarDays, Camera, CircleDot, Download, Dumbbell, FileText, Flag, Palette, Star, Target, Trophy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { traerTodo } from "@/lib/paginar";
import { useLiga } from "@/app/components/LigaContext";
import { TituloPagina } from "@/app/components/ui";
import type { EquipoLiga } from "@/lib/liga";
import type { JugadorBD, PartidoBD, EstadisticaPartidoBD } from "@/lib/tipos-db";
import type { CellHookData, UserOptions } from "jspdf-autotable";
import { guardarArchivo } from "@/lib/guardar-archivo";
import TopQuintetosPromedios from "@/app/components/estadisticas/TopQuintetosPromedios";
import { equipoDelPartido } from "@/lib/equipo-partido";
import { equiposDeTemporada, plantillaDeTemporada } from "@/lib/equipo-temporada";
import { esTemporadaAnterior } from "@/lib/liga";

type EstadisticaFila = Pick<
  EstadisticaPartidoBD,
  "jugador_id" | "partido_id" | "puntos" | "rebotes" | "asistencias" | "faltas" | "tiros_encestados" | "tiros_fallados" | "estado" | "equipo"
>;

type ResumenJugador = JugadorBD & {
  puntosTotales: number;
  rebotesTotales: number;
  asistenciasTotales: number;
  partidosJugados: number;
  faltasTotales: number;
  encestados: number;
  intentos: number;
  tcPct: number | null;
  fpg: number;
  ppg: number;
  rpg: number;
  apg: number;
};

type JugadorDestacado = JugadorBD & {
  puntosPartido: number;
  rebotesPartido: number;
  asistenciasPartido: number;
};

type GrupoFecha = {
  fecha: string;
  partidos: PartidoBD[];
  equiposParticipantes: Set<string>;
  jugadores: Map<string, JugadorDestacado>;
};

type JugadorExportable = Omit<ResumenJugador, "posicion"> & { posicion?: string | number | null };

type EquipoDestacado = EquipoLiga & { jugadoresDestacados: JugadorDestacado[] };

type JornadaDestacados = {
  fecha: string;
  numero: number;
  partidos: PartidoBD[];
  cruces: string[];
  equipos: EquipoDestacado[];
};

export default function Estadisticas() {
  const { liga, equipos, ruta, nombre: nombreLiga, temporada, logo: logoDeLiga, temporadaId, temporadas } = useLiga();
  // Prefijo para nombres de archivos exportados (PDF / imágenes).
  const prefijoArchivo = `${nombreLiga}_${temporada}`.replace(/[^a-zA-Z0-9]+/g, "_");
  const [jugadores, setJugadores] = useState<ResumenJugador[]>([]);
  const [partidosPorEquipo, setPartidosPorEquipo] = useState<Record<string, number>>({});
  // Funciones del plan de la liga: solo afectan a los PDF (las pantallas no cambian).
  const funcionesRef = useRef<string[] | null>(null);
  useEffect(() => {
    funcionesRef.current = null;
    supabase.rpc("funciones_liga", { p_liga: liga.id }).then(({ data, error }) => {
      if (!error && Array.isArray(data)) funcionesRef.current = data as string[];
    });
  }, [liga.id]);

  /** ¿El plan incluye tiros, porcentajes y faltas en los PDF? Consulta al momento si aún no se sabe. */
  async function incluyeEstadisticasAvanzadas(): Promise<boolean> {
    if (!funcionesRef.current) {
      const { data, error } = await supabase.rpc("funciones_liga", { p_liga: liga.id });
      if (error || !Array.isArray(data)) return true; // sin respuesta: el PDF queda como siempre
      funcionesRef.current = data as string[];
    }
    return funcionesRef.current.includes("estadisticas_avanzadas");
  }
  const [faseSeleccionada, setFaseSeleccionada] = useState<"serie_regular" | "finales">("finales");

  // Abre en "Finales" solo si la liga ya jugó partidos de finales;
  // si no (temporada regular o liga nueva), en "Serie Regular".
  useEffect(() => {
    let activo = true;
    void supabase
      .from("partidos")
      .select("id", { count: "exact", head: true })
      .eq("temporada_id", temporadaId)
      .eq("liga_id", liga.id)
      .eq("fase", "finales")
      .eq("estado", "Finalizado")
      .then(({ count }) => {
        if (activo && !count) setFaseSeleccionada("serie_regular");
      });
    return () => {
      activo = false;
    };
  }, [liga.id]);
  const [vistaSeleccionada, setVistaSeleccionada] = useState<"estadisticas" | "destacados" | "quintetos">("estadisticas");
  const [jornadasDestacados, setJornadasDestacados] = useState<JornadaDestacados[]>([]);
  const [jornadaSeleccionada, setJornadaSeleccionada] = useState("");
  const [jugadorExportandoId, setJugadorExportandoId] = useState<string | null>(null);
  const tarjetasDestacadosRef = useRef<Record<string, HTMLDivElement | null>>({});
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState("");
  const [usuarioAutenticado, setUsuarioAutenticado] = useState(false);



  // El enlace al editor solo se muestra a usuarios con una sesión activa.
  // La protección real de la ruta se realiza además en el servidor.
  useEffect(() => {
    let activo = true;

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (activo) setUsuarioAutenticado(Boolean(user));
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_evento, session) => {
      if (activo) setUsuarioAutenticado(Boolean(session?.user));
    });

    return () => {
      activo = false;
      subscription.unsubscribe();
    };
  }, []);

  async function cargarDatos() {
    setCargando(true);
    setErrorCarga("");

    try {
      await cargarJugadores();
    } catch (error) {
      console.error(
        "Error general cargando estadísticas:",
        error
      );

      setErrorCarga(
        "Ocurrió un error al cargar las estadísticas."
      );
    } finally {
      setCargando(false);
    }
  }

  async function cargarJugadores() {
    const [
      { data: jugadoresActuales, error: jugadoresError },
      { data: estadisticasData, error: estadisticasError },
      { data: partidosData, error: partidosError },
    ] = await Promise.all([
      traerTodo<JugadorBD>((desde, hasta) => supabase
        .from("jugadores")
        .select("*")
      .eq("liga_id", liga.id)
        .order("nombre").order("id").range(desde, hasta)),

      traerTodo<EstadisticaFila>((desde, hasta) => supabase
  .from("estadisticas_partido")
  .select(`
    jugador_id,
    partido_id,
    puntos,
    rebotes,
    asistencias,
    faltas,
    tiros_encestados,
    tiros_fallados,
    estado,
    equipo
  `)
      .eq("temporada_id", temporadaId)
      .eq("liga_id", liga.id)
      .order("id").range(desde, hasta)),

      traerTodo<PartidoBD>((desde, hasta) => supabase
        .from("partidos")
        .select("*")
      .eq("temporada_id", temporadaId)
      .eq("liga_id", liga.id)
        .eq("estado", "Finalizado")
        .eq("fase", faseSeleccionada)
        .order("id").range(desde, hasta)),
    ]);

    if (jugadoresError) {
      console.error("Error cargando jugadores:", jugadoresError);
      return;
    }

    if (estadisticasError) {
      console.error("Error cargando estadísticas por partido:", estadisticasError);
      return;
    }

    if (partidosError) {
      console.error("Error cargando partidos:", partidosError);
      return;
    }

    // En una temporada anterior, cada jugador con su equipo de entonces.
    const jugadoresData = plantillaDeTemporada<JugadorBD>(
      jugadoresActuales ?? [],
      !esTemporadaAnterior(temporadas, temporadaId) ? null : equiposDeTemporada(estadisticasData ?? [], partidosData ?? [])
    );

    const partidosFinalizados = new Set(
      (partidosData ?? []).map((partido) => Number(partido.id))
    );

    // ============================================================
    // ESTADÍSTICAS OFICIALES
    // Se calculan directamente partido por partido.
    //
    // PTS = suma de puntos de todos los partidos finalizados
    // REB = suma de rebotes de todos los partidos finalizados
    // AST = suma de asistencias de todos los partidos finalizados
    // JJ  = cantidad de partidos finalizados con registro estadístico
    //
    // Luego:
    // PPG = PTS / JJ
    // RPG = REB / JJ
    // APG = AST / JJ
    // ============================================================

    const acumuladosPorJugador = new Map<
      number,
      {
        partidos: Set<number>;
        puntos: number;
        rebotes: number;
        asistencias: number;
        faltas: number;
        encestados: number;
        intentos: number;
        partidosConRegistro: Set<number>;
      }
    >();
    // Partidos anotados con la planilla nueva (alguien tiene tiros o faltas).
    const partidosConRegistro = new Set(
      (estadisticasData ?? [])
        .filter((r) => (Number(r.faltas) || 0) + (Number(r.tiros_encestados) || 0) + (Number(r.tiros_fallados) || 0) > 0)
        .map((r) => Number(r.partido_id))
    );

    (estadisticasData ?? []).forEach((registro) => {
  const jugadorId = Number(registro.jugador_id);
  const partidoId = Number(registro.partido_id);

  // Solo cuentan partidos oficialmente finalizados.
  if (!partidosFinalizados.has(partidoId)) return;

  // ============================================================
  // ESTADO DEL JUGADOR
  //
  // 🟢 jugó       → cuenta como JJ y suma estadísticas
  // ⚪ no_jugo     → NO cuenta como JJ
  // 🔴 lesionado   → NO cuenta como JJ
  //
  // El valor por defecto "jugó" mantiene compatibles
  // los registros históricos.
  // ============================================================

  const estado =
    registro.estado === "no_jugo" ||
    registro.estado === "lesionado"
      ? registro.estado
      : "jugó";

  // Si no jugó o estuvo lesionado, ignoramos completamente
  // este registro para las estadísticas oficiales.
  if (estado !== "jugó") return;

  if (!acumuladosPorJugador.has(jugadorId)) {
    acumuladosPorJugador.set(jugadorId, {
      partidos: new Set<number>(),
      puntos: 0,
      rebotes: 0,
      asistencias: 0,
      faltas: 0,
      encestados: 0,
      intentos: 0,
      partidosConRegistro: new Set<number>(),
    });
  }

  const acumulado = acumuladosPorJugador.get(jugadorId)!;

  // El jugador SÍ participó en este partido.
  // Por eso cuenta como 1 JJ, aunque haya terminado con 0.
  acumulado.partidos.add(partidoId);

  acumulado.puntos += Number(registro.puntos) || 0;
  acumulado.rebotes += Number(registro.rebotes) || 0;
  acumulado.asistencias += Number(registro.asistencias) || 0;
  acumulado.faltas += Number(registro.faltas) || 0;
  if (partidosConRegistro.has(partidoId)) acumulado.partidosConRegistro.add(partidoId);
  acumulado.encestados += Number(registro.tiros_encestados) || 0;
  acumulado.intentos += (Number(registro.tiros_encestados) || 0) + (Number(registro.tiros_fallados) || 0);
});

    const jugadoresConEstadisticas =
      jugadoresData.filter((jugador) => acumuladosPorJugador.has(Number(jugador.id))).map((jugador): ResumenJugador => {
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

          partidosJugados,
          faltasTotales: acumulado?.faltas ?? 0,
          encestados: acumulado?.encestados ?? 0,
          intentos: acumulado?.intentos ?? 0,
          // % de tiros de campo y faltas por partido (desde la planilla nueva).
          tcPct: acumulado?.intentos ? Math.round((acumulado.encestados / acumulado.intentos) * 100) : null,
          // Faltas por partido: solo sobre los partidos anotados con faltas/tiros.
          fpg: acumulado?.partidosConRegistro.size
            ? Number(((acumulado.faltas ?? 0) / acumulado.partidosConRegistro.size).toFixed(1))
            : 0,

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
        };
      });


    // ============================================================
    // DESTACADOS AGRUPADOS POR JORNADA (FECHA DEL PARTIDO)
    // La tabla partidos no contiene un número de jornada; por eso
    // cada fecha de juego se agrupa como una jornada dentro de la fase.
    // ============================================================
    const normalizarEquipo = (valor: unknown) =>
      String(valor ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .toLowerCase();

    const partidosPorEquipoCalculados: Record<string, number> = {};
    (partidosData ?? []).forEach((partido) => {
      [partido.equipo_local, partido.equipo_visitante].forEach((nombreEquipo) => {
        const equipoNormalizado = normalizarEquipo(nombreEquipo);
        if (equipoNormalizado) {
          partidosPorEquipoCalculados[equipoNormalizado] = (partidosPorEquipoCalculados[equipoNormalizado] ?? 0) + 1;
        }
      });
    });
    setPartidosPorEquipo(partidosPorEquipoCalculados);

    const jugadoresPorId = new Map(
      jugadoresData.map((jugador) => [String(jugador.id), jugador] as const)
    );

    const estadisticasPorPartido = new Map<string, EstadisticaFila[]>();
    (estadisticasData ?? []).forEach((registro) => {
      const id = String(registro.partido_id);
      const actuales = estadisticasPorPartido.get(id) ?? [];
      actuales.push(registro);
      estadisticasPorPartido.set(id, actuales);
    });

    const gruposPorFecha = new Map<string, GrupoFecha>();

    (partidosData ?? []).forEach((partido) => {
      const fecha = String(partido.fecha ?? "").slice(0, 10);
      if (!fecha) return;

      if (!gruposPorFecha.has(fecha)) {
        gruposPorFecha.set(fecha, {
          fecha,
          partidos: [],
          equiposParticipantes: new Set<string>(),
          jugadores: new Map<string, JugadorDestacado>(),
        });
      }

      const grupo = gruposPorFecha.get(fecha)!;
      grupo.partidos.push(partido);
      [partido.equipo_local, partido.equipo_visitante].forEach((nombre) => {
        if (nombre) grupo.equiposParticipantes.add(normalizarEquipo(nombre));
      });

      (estadisticasPorPartido.get(String(partido.id)) ?? []).forEach((registro) => {
        if (registro.estado === "no_jugo" || registro.estado === "lesionado") return;

        const jugador = jugadoresPorId.get(String(registro.jugador_id));
        if (!jugador) return;

        const idJugador = String(jugador.id);
        if (!grupo.jugadores.has(idJugador)) {
          grupo.jugadores.set(idJugador, {
            ...jugador,
            // El equipo de ese partido, no el actual.
            equipo: equipoDelPartido(registro, jugador.equipo),
            puntosPartido: 0,
            rebotesPartido: 0,
            asistenciasPartido: 0,
          });
        }

        const acumulado = grupo.jugadores.get(idJugador)!;
        acumulado.puntosPartido += Number(registro.puntos) || 0;
        acumulado.rebotesPartido += Number(registro.rebotes) || 0;
        acumulado.asistenciasPartido += Number(registro.asistencias) || 0;
      });
    });

    const jornadasCronologicas = Array.from(gruposPorFecha.values()).sort(
      (a, b) => a.fecha.localeCompare(b.fecha)
    );

    const jornadasCalculadas = jornadasCronologicas.map((grupo, index) => ({
      fecha: grupo.fecha,
      numero: index + 1,
      partidos: grupo.partidos,
      cruces: grupo.partidos.map(
        (partido) => `${partido.equipo_local} vs ${partido.equipo_visitante}`
      ),
      equipos: equipos
        .filter((equipo) =>
          grupo.equiposParticipantes.has(normalizarEquipo(equipo.nombre))
        )
        .map((equipo) => ({
          ...equipo,
          jugadoresDestacados: Array.from(grupo.jugadores.values())
            .filter(
              (jugador) =>
                normalizarEquipo(jugador.equipo) === normalizarEquipo(equipo.nombre) &&
                Number(jugador.puntosPartido) > 0
            )
            .sort(
              (a, b) =>
                Number(b.puntosPartido) - Number(a.puntosPartido) ||
                Number(b.rebotesPartido) - Number(a.rebotesPartido) ||
                Number(b.asistenciasPartido) - Number(a.asistenciasPartido)
            )
            .slice(0, 2),
        }))
        .filter((equipo) => equipo.jugadoresDestacados.length > 0),
    }));

    // Presentamos primero la jornada más reciente, conservando su número cronológico.
    setJornadasDestacados([...jornadasCalculadas].reverse());
    setJornadaSeleccionada(jornadasCalculadas[jornadasCalculadas.length - 1]?.fecha ?? "");

    setJugadores(jugadoresConEstadisticas);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial desde la API
    cargarDatos();
  }, [faseSeleccionada]);

  // ============================================================
  // RANKING GENERAL
  // Los lideratos se ordenan por TOTALES acumulados, no por promedio.
  // ============================================================

  // Tiros y faltas se registran desde la planilla nueva: columnas solo si hay datos.
  const hayTiros = jugadores.some((j) => Number(j.intentos) > 0);
  const hayFaltas = jugadores.some((j) => Number(j.faltasTotales) > 0);
  const jugadoresOrdenados = [...jugadores].sort((a, b) => {
    const puntos = Number(b.puntosTotales ?? 0) - Number(a.puntosTotales ?? 0);

    if (puntos !== 0) return puntos;

    const rebotes =
      Number(b.rebotesTotales ?? 0) - Number(a.rebotesTotales ?? 0);

    if (rebotes !== 0) return rebotes;

    const asistencias =
      Number(b.asistenciasTotales ?? 0) -
      Number(a.asistenciasTotales ?? 0);

    if (asistencias !== 0) return asistencias;

    return String(a.nombre ?? "").localeCompare(
      String(b.nombre ?? "")
    );
  });

  // ==========================================
  // LIDERATOS COMPLETOS DE LA LIGA
  // CRITERIO: TOTAL ACUMULADO
  // ==========================================

  const rankingPuntos = [...jugadores].sort((a, b) => {
    const diferencia =
      Number(b.puntosTotales ?? 0) - Number(a.puntosTotales ?? 0);

    if (diferencia !== 0) return diferencia;

    const jj =
      Number(b.partidosJugados ?? 0) -
      Number(a.partidosJugados ?? 0);

    if (jj !== 0) return jj;

    return String(a.nombre ?? "").localeCompare(
      String(b.nombre ?? "")
    );
  });

  const rankingRebotes = [...jugadores].sort((a, b) => {
    const diferencia =
      Number(b.rebotesTotales ?? 0) - Number(a.rebotesTotales ?? 0);

    if (diferencia !== 0) return diferencia;

    const jj =
      Number(b.partidosJugados ?? 0) -
      Number(a.partidosJugados ?? 0);

    if (jj !== 0) return jj;

    return String(a.nombre ?? "").localeCompare(
      String(b.nombre ?? "")
    );
  });

  // Líderes en tiros de campo: % con un mínimo de intentos para que nadie
  // lidere con 1 de 1 (el mayor entre 5 y el 20 % de quien más intentó).
  const maxIntentos = Math.max(0, ...jugadores.map((j) => Number(j.intentos) || 0));
  const minimoIntentos = Math.max(5, Math.ceil(maxIntentos * 0.2));
  const rankingTiros = jugadores
    .filter((j) => (Number(j.intentos) || 0) >= minimoIntentos)
    .sort(
      (a, b) =>
        Number(b.encestados) / Number(b.intentos) - Number(a.encestados) / Number(a.intentos) ||
        Number(b.encestados) - Number(a.encestados) ||
        String(a.nombre ?? "").localeCompare(String(b.nombre ?? ""))
    );

  const rankingAsistencias = [...jugadores].sort((a, b) => {
    const diferencia =
      Number(b.asistenciasTotales ?? 0) -
      Number(a.asistenciasTotales ?? 0);

    if (diferencia !== 0) return diferencia;

    const jj =
      Number(b.partidosJugados ?? 0) -
      Number(a.partidosJugados ?? 0);

    if (jj !== 0) return jj;

    return String(a.nombre ?? "").localeCompare(
      String(b.nombre ?? "")
    );
  });

  const jornadaActual =
    jornadasDestacados.find((jornada) => jornada.fecha === jornadaSeleccionada) ??
    jornadasDestacados[0] ??
    null;

  async function exportarLideratosPDF() {
    try {
      if (jugadores.length === 0) {
        alert("No hay jugadores disponibles para exportar los lideratos.");
        return;
      }
      // El PDF de lideratos conserva puntos, rebotes y asistencias en todos los planes.
      const avanzadas = await incluyeEstadisticasAvanzadas();

      const jspdfModule = await import("jspdf");
      const autoTableModule = await import("jspdf-autotable");

      const jsPDF = jspdfModule.default;
      const autoTable =
        (autoTableModule.default || autoTableModule) as (doc: InstanceType<typeof jsPDF>, opciones: UserOptions) => void;

      const doc = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
      });

      const fecha = new Date().toLocaleDateString("es-DO", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      });

      let logoData: string | null = null;

      try {
        const respuesta = await fetch(logoDeLiga);

        if (respuesta.ok) {
          const blob = await respuesta.blob();

          logoData = await new Promise<string>((resolve, reject) => {
            const lector = new FileReader();

            lector.onloadend = () => {
              if (typeof lector.result === "string") {
                resolve(lector.result);
              } else {
                reject(new Error("No se pudo convertir el logo"));
              }
            };

            lector.onerror = () => {
              reject(new Error("Error leyendo el logo"));
            };

            lector.readAsDataURL(blob);
          });
        }
      } catch (error) {
        console.error(`No se pudo cargar el logo de ${nombreLiga}:`, error);
      }

      const dibujarEncabezadoLideratos = (
        tituloPrincipal: string,
        subtitulo: string,
        paginaRanking: number,
        totalPaginasRanking: number
      ) => {
        const pageWidth = doc.internal.pageSize.getWidth();

        doc.setFillColor(247, 249, 252);
        doc.rect(0, 0, pageWidth, 45, "F");

        if (logoData) {
          try {
            const propiedades = doc.getImageProperties(logoData);
            const altoLogo = 29;
            const anchoLogo =
              (propiedades.width * altoLogo) / propiedades.height;

            doc.addImage(
              logoData,
              "PNG",
              12,
              6,
              anchoLogo,
              altoLogo
            );
          } catch (error) {
            console.error(
              `No se pudo insertar el logo de ${nombreLiga} en el PDF:`,
              error
            );
          }
        }

        // TÍTULO PRINCIPAL GRANDE Y CLARO
        doc.setFont("helvetica", "bold");
        doc.setFontSize(20);
        doc.setTextColor(20, 50, 100);
        doc.text("LIDERATOS DE LA LIGA", pageWidth / 2, 14, {
          align: "center",
        });

        doc.setFontSize(15);
        doc.text(tituloPrincipal, pageWidth / 2, 22, {
          align: "center",
        });

        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        doc.setTextColor(75, 80, 90);
        doc.text(
          `${nombreLiga} · TORNEO ${temporada} · RANKING OFICIAL`,
          pageWidth / 2,
          29,
          { align: "center" }
        );

        doc.setFontSize(8.5);
        doc.text(subtitulo, pageWidth / 2, 35, {
          align: "center",
        });

        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        doc.setTextColor(20, 50, 100);
        doc.text(
          `Clasificación ${paginaRanking} de ${totalPaginasRanking}`,
          pageWidth - 12,
          35,
          { align: "right" }
        );

        doc.setDrawColor(20, 50, 100);
        doc.setLineWidth(0.8);
        doc.line(12, 41, pageWidth - 12, 41);
      };

      const dibujarPieLideratos = (
        pagina: number,
        totalPaginas: number
      ) => {
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();

        doc.setDrawColor(20, 50, 100);
        doc.setLineWidth(0.45);
        doc.line(12, pageHeight - 14, pageWidth - 12, pageHeight - 14);

        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(90, 90, 90);
        doc.text(`Fecha de emisión: ${fecha}`, 12, pageHeight - 7);

        doc.setFont("helvetica", "bold");
        doc.setTextColor(20, 50, 100);
        doc.text(
          `Diseño y desarrollo: ${autorLiga(liga.slug)}`,
          pageWidth / 2,
          pageHeight - 7,
          { align: "center" }
        );

        doc.setFont("helvetica", "normal");
        doc.setTextColor(90, 90, 90);
        doc.text(
          `Página ${pagina} de ${totalPaginas}`,
          pageWidth - 12,
          pageHeight - 7,
          { align: "right" }
        );
      };

      const crearPaginaRanking = (
        lista: JugadorExportable[],
        campo: "puntosTotales" | "rebotesTotales" | "asistenciasTotales" | "tiros",
        titulo: string,
        subtitulo: string,
        inicio: number,
        fin: number,
        numeroPaginaRanking: number,
        totalPaginasRanking: number
      ) => {
        const filas = lista.slice(inicio, fin).map((jugador, index) => [
          String(inicio + index + 1),
          String(jugador.nombre ?? ""),
          String(jugador.equipo ?? "—"),
          String(jugador.partidosJugados ?? 0),
          campo === "tiros"
            ? `${jugador.tcPct ?? 0}%  (${jugador.encestados}/${jugador.intentos})`
            : Number(jugador[campo] ?? 0),
        ]);

        dibujarEncabezadoLideratos(
          titulo,
          subtitulo,
          numeroPaginaRanking,
          totalPaginasRanking
        );

        autoTable(doc, {
          startY: 49,
          head: [
            [
              "POSICIÓN",
              "JUGADOR",
              "EQUIPO",
              "JJ",
              campo === "puntosTotales"
                ? "PUNTOS TOTALES"
                : campo === "rebotesTotales"
                ? "REBOTES TOTALES"
                : campo === "tiros"
                ? "% TIROS DE CAMPO (TC)"
                : "ASISTENCIAS TOTALES",
            ],
          ],
          body: filas,
          theme: "grid",
          tableWidth: 273,
          margin: {
            top: 49,
            right: 12,
            bottom: 18,
            left: 12,
          },
          styles: {
            fontSize: 10,
            cellPadding: 2.7,
            minCellHeight: 9,
            valign: "middle",
            lineColor: [195, 201, 210],
            lineWidth: 0.25,
            textColor: [45, 50, 60],
            overflow: "linebreak",
          },
          headStyles: {
            fillColor: [20, 50, 100],
            textColor: [255, 255, 255],
            fontStyle: "bold",
            halign: "center",
            valign: "middle",
            fontSize: 9.5,
            cellPadding: 3,
          },
          alternateRowStyles: {
            fillColor: [247, 249, 252],
          },
          columnStyles: {
            0: {
              halign: "center",
              cellWidth: 25,
              fontStyle: "bold",
            },
            1: {
              cellWidth: 92,
              fontStyle: "bold",
            },
            2: {
              cellWidth: 62,
            },
            3: {
              halign: "center",
              cellWidth: 24,
            },
            4: {
              halign: "center",
              cellWidth: 70,
              fontStyle: "bold",
              fontSize: 11,
            },
          },
        });
      };

      // Cada liderato ocupa 2 páginas para que los renglones sean
      // grandes, claros y fáciles de leer. Son 44 jugadores: 22 + 22.
      const rankings = [
        {
          lista: rankingPuntos,
          campo: "puntosTotales" as const,
          titulo: "LÍDERES EN PUNTOS",
          subtitulo: "Puntos totales acumulados · Mayor a menor",
        },
        {
          lista: rankingRebotes,
          campo: "rebotesTotales" as const,
          titulo: "LÍDERES EN REBOTES",
          subtitulo: "Rebotes totales acumulados · Mayor a menor",
        },
        {
          lista: rankingAsistencias,
          campo: "asistenciasTotales" as const,
          titulo: "LÍDERES EN ASISTENCIAS",
          subtitulo: "Asistencias totales acumuladas · Mayor a menor",
        },
      ];

      // Tiros de campo solo cuando la liga ya los anota con la planilla nueva.
      const rankingsPDF: {
        lista: JugadorExportable[];
        campo: "puntosTotales" | "rebotesTotales" | "asistenciasTotales" | "tiros";
        titulo: string;
        subtitulo: string;
      }[] = [
        ...rankings,
        ...(avanzadas && rankingTiros.length > 0
          ? [{
              lista: rankingTiros,
              campo: "tiros" as const,
              titulo: "LÍDERES EN TIROS DE CAMPO",
              subtitulo: `Porcentaje de tiros de campo · Mínimo ${minimoIntentos} intentos`,
            }]
          : []),
      ];

      // 13 jugadores por página (lo que cabe con filas grandes y legibles);
      // cada página lleva su encabezado y las páginas dependen de cuántos hay.
      const POR_PAGINA = 13;
      rankingsPDF.forEach((ranking, rankingIndex) => {
        const totalPaginasRanking = Math.max(1, Math.ceil(ranking.lista.length / POR_PAGINA));
        for (let pagina = 0; pagina < totalPaginasRanking; pagina++) {
          if (rankingIndex > 0 || pagina > 0) doc.addPage();
          crearPaginaRanking(
            ranking.lista,
            ranking.campo,
            ranking.titulo,
            ranking.subtitulo,
            pagina * POR_PAGINA,
            (pagina + 1) * POR_PAGINA,
            pagina + 1,
            totalPaginasRanking
          );
        }
      });

      const totalPaginas = doc.getNumberOfPages();

      for (let pagina = 1; pagina <= totalPaginas; pagina++) {
        doc.setPage(pagina);
        dibujarPieLideratos(pagina, totalPaginas);
      }

      await guardarArchivo(
        doc.output("blob"),
        `Lideratos_${prefijoArchivo}_${new Date()
          .toISOString()
          .slice(0, 10)}.pdf`,
        "application/pdf"
      );
    } catch (error) {
      console.error("Error al generar el PDF de lideratos:", error);
      alert(
        "No se pudo generar el PDF de lideratos. Inténtalo nuevamente."
      );
    }
  }

  async function exportarPDF() {
    try {
      if (jugadoresOrdenados.length === 0) {
        alert(
          "No hay jugadores disponibles para exportar."
        );
        return;
      }

      // Sin "estadísticas avanzadas" en el plan, el PDF no lleva TC, TC% ni FPG.
      const avanzadas = await incluyeEstadisticasAvanzadas();
      const tirosEnPDF = hayTiros && avanzadas;
      const faltasEnPDF = hayFaltas && avanzadas;

      const jspdfModule = await import("jspdf");
      const autoTableModule = await import("jspdf-autotable");

      const jsPDF = jspdfModule.default;
      const autoTable =
        (
          autoTableModule.default ||
          autoTableModule
        ) as (doc: InstanceType<typeof jsPDF>, opciones: UserOptions) => void;

      const doc = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
      });

      const fecha = new Date().toLocaleDateString(
        "es-DO",
        {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
        }
      );

      const jugadoresExportacion =
        jugadoresOrdenados.map((jugador, index) => ({
          ...jugador,
          posicion: index + 1,
        }));

      const obtenerLider = (
        campo: "puntosTotales" | "rebotesTotales" | "asistenciasTotales"
      ) => {
        const ordenados = [
          ...jugadoresExportacion,
        ].sort(
          (a, b) =>
            Number(b[campo] ?? 0) -
            Number(a[campo] ?? 0)
        );

        return ordenados[0] ?? null;
      };

      const liderPuntos =
        obtenerLider("puntosTotales");

      const liderRebotes =
        obtenerLider("rebotesTotales");

      const liderAsistencias =
        obtenerLider("asistenciasTotales");

      const maxPuntos = Math.max(
        ...jugadoresExportacion.map((jugador) =>
          Number(jugador.puntosTotales ?? 0)
        ),
        0
      );

      const maxRebotes = Math.max(
        ...jugadoresExportacion.map((jugador) =>
          Number(jugador.rebotesTotales ?? 0)
        ),
        0
      );

      const maxAsistencias = Math.max(
        ...jugadoresExportacion.map((jugador) =>
          Number(jugador.asistenciasTotales ?? 0)
        ),
        0
      );

      let logoData: string | null = null;

      try {
        const respuesta = await fetch(
          logoDeLiga
        );

        if (respuesta.ok) {
          const blob = await respuesta.blob();

          logoData = await new Promise<string>(
            (resolve, reject) => {
              const lector = new FileReader();

              lector.onloadend = () => {
                if (
                  typeof lector.result === "string"
                ) {
                  resolve(lector.result);
                } else {
                  reject(
                    new Error(
                      "No se pudo convertir el logo"
                    )
                  );
                }
              };

              lector.onerror = () => {
                reject(
                  new Error(
                    "Error leyendo el logo"
                  )
                );
              };

              lector.readAsDataURL(blob);
            }
          );
        }
      } catch (error) {
        console.error(
          `No se pudo cargar el logo de ${nombreLiga}:`,
          error
        );
      }

      const dibujarEncabezado = (
        subtitulo = ""
      ) => {
        const pageWidth =
          doc.internal.pageSize.getWidth();

        const centro = pageWidth / 2;

        // Primero se pinta el fondo del encabezado.
        // El logo se agrega DESPUÉS para que nunca quede tapado.
        doc.setFillColor(
          247,
          249,
          252
        );

        doc.rect(
          0,
          0,
          pageWidth,
          39,
          "F"
        );

        // Logo oficial LIBAVIME en la esquina superior izquierda.
        // Esta función se ejecuta en las 3 páginas del PDF.
        if (logoData) {
          try {
            const propiedades =
              doc.getImageProperties(logoData);

            const altoLogo = 28;

            const anchoLogo =
              (propiedades.width * altoLogo) /
              propiedades.height;

            doc.addImage(
              logoData,
              "PNG",
              12,
              5,
              anchoLogo,
              altoLogo
            );
          } catch (error) {
            console.error(
              `No se pudo insertar el logo de ${nombreLiga} en el PDF:`,
              error
            );
          }
        }

        doc.setFont(
          "helvetica",
          "bold"
        );

        doc.setFontSize(18);

        doc.setTextColor(
          20,
          50,
          100
        );

        doc.text(
          "ESTADÍSTICAS OFICIALES DE JUGADORES",
          centro,
          16,
          {
            align: "center",
          }
        );

        doc.setFontSize(12);

        doc.text(
          liga.nombre.toUpperCase(),
          centro,
          24,
          {
            align: "center",
          }
        );

        doc.setFont(
          "helvetica",
          "normal"
        );

        doc.setFontSize(9.5);

        doc.setTextColor(
          90,
          90,
          90
        );

        doc.text(
          subtitulo ||
            `TORNEO ${temporada} · ${nombreLiga}`,
          centro,
          31,
          {
            align: "center",
          }
        );

        doc.setDrawColor(
          20,
          50,
          100
        );

        doc.setLineWidth(0.7);

        doc.line(
          12,
          39,
          pageWidth - 12,
          39
        );
      };

      const dibujarResumen = () => {
        const pageWidth =
          doc.internal.pageSize.getWidth();

        const margen = 12;
        const separacion = 4;
        const cantidad = 4;

        const anchoTotal =
          pageWidth -
          margen * 2 -
          separacion * (cantidad - 1);

        const anchoTarjeta =
          anchoTotal / cantidad;

        const y = 46;
        const alto = 20;

        const tarjetas = [
          {
            titulo: "LÍDER EN PUNTOS",
            valor: liderPuntos
              ? `${liderPuntos.nombre} · ${Number(
                  liderPuntos.puntosTotales ?? 0
                )} PTS`
              : "Sin datos",
            color: [188, 90, 42] as [
              number,
              number,
              number
            ],
          },
          {
            titulo: "LÍDER EN REBOTES",
            valor: liderRebotes
              ? `${liderRebotes.nombre} · ${Number(
                  liderRebotes.rebotesTotales ?? 0
                )} REB`
              : "Sin datos",
            color: [88, 110, 171] as [
              number,
              number,
              number
            ],
          },
          {
            titulo: "LÍDER EN ASISTENCIAS",
            valor: liderAsistencias
              ? `${liderAsistencias.nombre} · ${Number(
                  liderAsistencias.asistenciasTotales ?? 0
                )} AST`
              : "Sin datos",
            color: [161, 91, 31] as [
              number,
              number,
              number
            ],
          },
          {
            titulo: "JUGADORES REGISTRADOS",
            valor: `${jugadoresExportacion.length} jugadores`,
            color: [20, 50, 100] as [
              number,
              number,
              number
            ],
          },
        ];

        tarjetas.forEach(
          (tarjeta, index) => {
            const x =
              margen +
              index *
                (anchoTarjeta + separacion);

            doc.setFillColor(
              255,
              255,
              255
            );

            doc.setDrawColor(
              225,
              230,
              238
            );

            doc.roundedRect(
              x,
              y,
              anchoTarjeta,
              alto,
              2,
              2,
              "FD"
            );

            doc.setFillColor(
              ...tarjeta.color
            );

            doc.roundedRect(
              x,
              y,
              2.8,
              alto,
              2,
              2,
              "F"
            );

            doc.setFont(
              "helvetica",
              "bold"
            );

            doc.setFontSize(7.5);

            doc.setTextColor(
              100,
              100,
              100
            );

            doc.text(
              tarjeta.titulo,
              x + 6,
              y + 7
            );

            doc.setFontSize(9.5);

            doc.setTextColor(
              ...tarjeta.color
            );

            const valor =
              doc.splitTextToSize(
                tarjeta.valor,
                anchoTarjeta - 10
              );

            doc.text(
              valor,
              x + 6,
              y + 14
            );
          }
        );
      };

      const dibujarPie = (
        pagina: number,
        totalPaginas: number
      ) => {
        const pageWidth =
          doc.internal.pageSize.getWidth();

        const pageHeight =
          doc.internal.pageSize.getHeight();

        doc.setDrawColor(
          20,
          50,
          100
        );

        doc.setLineWidth(0.45);

        doc.line(
          12,
          pageHeight - 14,
          pageWidth - 12,
          pageHeight - 14
        );

        doc.setFont(
          "helvetica",
          "normal"
        );

        doc.setFontSize(7.5);

        doc.setTextColor(
          90,
          90,
          90
        );

        doc.text(
          `Fecha de emisión: ${fecha}`,
          12,
          pageHeight - 7
        );

        doc.setFont(
          "helvetica",
          "bold"
        );

        doc.setTextColor(
          20,
          50,
          100
        );

        doc.text(
          `Diseño y desarrollo: ${autorLiga(liga.slug)}`,
          pageWidth / 2,
          pageHeight - 7,
          {
            align: "center",
          }
        );

        doc.setFont(
          "helvetica",
          "normal"
        );

        doc.setTextColor(
          90,
          90,
          90
        );

        doc.text(
          `Página ${pagina} de ${totalPaginas}`,
          pageWidth - 12,
          pageHeight - 7,
          {
            align: "right",
          }
        );
      };

      const encabezados = [
        [
          "POS",
          "JUGADOR",
          "EQUIPO",
          "JJ",
          "PTS",
          "PPG",
          "REB",
          "RPG",
          "AST",
          "APG",
          ...(tirosEnPDF ? ["TC", "TC%"] : []),
          ...(faltasEnPDF ? ["FPG"] : []),
        ],
      ];

      const crearFilas = (
        lista: JugadorExportable[]
      ) =>
        lista.map((jugador) => [
          String(jugador.posicion),
          String(jugador.nombre ?? ""),
          String(jugador.equipo ?? ""),
          String(
            jugador.partidosJugados ?? 0
          ),
          String(
            jugador.puntosTotales ?? 0
          ),
          Number(
            jugador.ppg ?? 0
          ).toFixed(1),
          String(
            jugador.rebotesTotales ?? 0
          ),
          Number(
            jugador.rpg ?? 0
          ).toFixed(1),
          String(
            jugador.asistenciasTotales ?? 0
          ),
          Number(
            jugador.apg ?? 0
          ).toFixed(1),
          ...(tirosEnPDF
            ? [
                Number(jugador.intentos) > 0 ? `${jugador.encestados}/${jugador.intentos}` : "—",
                jugador.tcPct == null ? "—" : `${jugador.tcPct}%`,
              ]
            : []),
          ...(faltasEnPDF ? [Number(jugador.fpg ?? 0).toFixed(1)] : []),
        ]);

      const estiloTabla = (
        inicioY: number,
        lista: JugadorExportable[]
      ): UserOptions => ({
        startY: inicioY,
        head: encabezados,
        body: crearFilas(lista),
        theme: "grid" as const,
        tableWidth: 273,
        margin: {
          top: inicioY,
          right: 12,
          bottom: 18,
          left: 12,
        },
        styles: {
          fontSize: 7.4,
          cellPadding: {
            top: 1.35,
            right: 1.5,
            bottom: 1.35,
            left: 1.5,
          },
          valign: "middle" as const,
          lineColor: [
            215,
            220,
            228,
          ],
          lineWidth: 0.15,
          textColor: [
            70,
            75,
            85,
          ],
        },
        headStyles: {
          fillColor: [
            20,
            50,
            100,
          ],
          textColor: [
            255,
            255,
            255,
          ],
          fontStyle: "bold" as const,
          halign: "center" as const,
          fontSize: 7.5,
          cellPadding: 1.7,
        },
        alternateRowStyles: {
          fillColor: [
            247,
            249,
            252,
          ],
        },
        // Sin columnas nuevas: los mismos anchos de siempre. Con tiros/faltas
        // se reparten los 273 mm entre todas las columnas.
        columnStyles: (() => {
          const extras = (tirosEnPDF ? 2 : 0) + (faltasEnPDF ? 1 : 0);
          const fijas = extras ? [12, 56, 40] : [14, 68, 50];
          const numericas = 7 + extras;
          const ancho = extras ? (273 - fijas.reduce((s, v) => s + v, 0)) / numericas : 20;
          const estilos: Record<number, { halign?: "center"; cellWidth: number }> = {
            0: { halign: "center", cellWidth: fijas[0] },
            1: { cellWidth: fijas[1] },
            2: { cellWidth: fijas[2] },
          };
          for (let c = 3; c < 3 + numericas; c++) estilos[c] = { halign: "center", cellWidth: ancho };
          return estilos;
        })(),
        didParseCell: (
          data: CellHookData
        ) => {
          if (
            data.section !== "body"
          ) {
            return;
          }

          const jugador =
            lista[data.row.index];

          if (!jugador) return;

          if (
            data.column.index === 4 &&
            maxPuntos > 0 &&
            Number(
              jugador.puntosTotales ?? 0
            ) === maxPuntos
          ) {
            data.cell.styles.fillColor = [
              255,
              245,
              230,
            ];

            data.cell.styles.textColor = [
              160,
              75,
              25,
            ];

            data.cell.styles.fontStyle =
              "bold";
          }

          if (
            data.column.index === 6 &&
            maxRebotes > 0 &&
            Number(
              jugador.rebotesTotales ?? 0
            ) === maxRebotes
          ) {
            data.cell.styles.fillColor = [
              238,
              243,
              255,
            ];

            data.cell.styles.textColor = [
              55,
              75,
              145,
            ];

            data.cell.styles.fontStyle =
              "bold";
          }

          if (
            data.column.index === 8 &&
            maxAsistencias > 0 &&
            Number(
              jugador.asistenciasTotales ?? 0
            ) === maxAsistencias
          ) {
            data.cell.styles.fillColor = [
              255,
              246,
              228,
            ];

            data.cell.styles.textColor = [
              140,
              90,
              20,
            ];

            data.cell.styles.fontStyle =
              "bold";
          }
        },
      });

      // 15 jugadores en la primera página (lleva el resumen) y 18 en las
      // siguientes; las páginas dependen de cuántos jugadores hay.
      dibujarEncabezado(
        `TORNEO ${temporada} · ${nombreLiga} · RANKING OFICIAL`
      );
      dibujarResumen();
      autoTable(doc, estiloTabla(72, jugadoresExportacion.slice(0, 15)));
      for (let inicio = 15; inicio < jugadoresExportacion.length; inicio += 18) {
        const fin = Math.min(inicio + 18, jugadoresExportacion.length);
        doc.addPage();
        dibujarEncabezado(
          `TORNEO ${temporada} · ${nombreLiga} · CONTINUACIÓN · POSICIONES ${inicio + 1}–${fin}`
        );
        autoTable(doc, estiloTabla(45, jugadoresExportacion.slice(inicio, fin)));
      }

      // Numeración y pie de página en las tres páginas.
      const totalPaginas =
        doc.getNumberOfPages();

      for (
        let pagina = 1;
        pagina <= totalPaginas;
        pagina++
      ) {
        doc.setPage(pagina);

        dibujarPie(
          pagina,
          totalPaginas
        );
      }

      await guardarArchivo(
        doc.output("blob"),
        `Estadisticas_${prefijoArchivo}_${new Date()
          .toISOString()
          .slice(0, 10)}.pdf`,
        "application/pdf"
      );
    } catch (error) {
      console.error(
        "Error al generar el PDF:",
        error
      );

      alert(
        "No se pudo generar el PDF. Inténtalo nuevamente."
      );
    }
  }


  async function descargarTarjetaDestacada(
    jugador: JugadorDestacado,
    equipo: EquipoDestacado,
    indice: number,
    fechaJornada: string,
    formato: "story" | "feed"
  ) {
    const tarjetaId = fechaJornada + "-" + (equipo.slug ?? equipo.nombre) + "-" + jugador.id;
    const tarjeta = tarjetasDestacadosRef.current[tarjetaId];

    if (!tarjeta || !tarjeta.isConnected) {
      alert("No se encontró la tarjeta que deseas descargar. Vuelve a seleccionar la jornada.");
      return;
    }

    const claveExportacion = tarjetaId + ":" + formato;
    setJugadorExportandoId(claveExportacion);

    try {
      // Safari móvil puede omitir imágenes al convertir HTML mediante SVG foreignObject.
      // Por eso se dibujan logo, fotografía, textos y estadísticas directamente en canvas.
      const cargarImagen = async (fuente: string, descripcion: string): Promise<HTMLImageElement> => {
        if (!fuente) throw new Error("No se encontró " + descripcion + ".");

        const url = new URL(fuente, window.location.origin);
        const ruta = url.origin === window.location.origin
          ? url.pathname + url.search
          : "/api/imagen-exportacion?src=" + encodeURIComponent(url.href);

        const respuesta = await fetch(ruta, { cache: "force-cache" });
        if (!respuesta.ok) {
          let detalle = "";
          try {
            const cuerpo = await respuesta.json();
            detalle = cuerpo && cuerpo.error ? " " + cuerpo.error : "";
          } catch {}
          throw new Error("No se pudo cargar " + descripcion + "." + detalle);
        }

        const blob = await respuesta.blob();
        if (!blob.type.startsWith("image/") || blob.size === 0) {
          throw new Error(descripcion + " no es un archivo de imagen válido.");
        }

        const dataUrl = await new Promise<string>((resolve, reject) => {
          const lector = new FileReader();
          lector.onload = () => {
            if (typeof lector.result === "string") resolve(lector.result);
            else reject(new Error("No se pudo preparar " + descripcion + "."));
          };
          lector.onerror = () => reject(new Error("No se pudo leer " + descripcion + "."));
          lector.readAsDataURL(blob);
        });

        const imagen = new window.Image();
        imagen.src = dataUrl;
        if (typeof imagen.decode === "function") {
          await imagen.decode();
        } else {
          await new Promise<void>((resolve, reject) => {
            imagen.onload = () => resolve();
            imagen.onerror = () => reject(new Error("No se pudo decodificar " + descripcion + "."));
          });
        }

        if (!imagen.naturalWidth || !imagen.naturalHeight) {
          throw new Error(descripcion + " llegó vacía.");
        }
        return imagen;
      };

      const fotoJugador =
        jugador.foto &&
        (jugador.foto.startsWith("http") || jugador.foto.startsWith("/"))
          ? jugador.foto
          : logoDeLiga;

      const [logo, foto] = await Promise.all([
        cargarImagen(equipo.logo, "el escudo de " + equipo.nombre),
        cargarImagen(fotoJugador, "la fotografía de " + (jugador.nombre || "el jugador")),
      ]);

      const esHistoria = formato === "story";
      const anchoFinal = 1080;
      const altoFinal = esHistoria ? 1920 : 1350;
      const canvas = document.createElement("canvas");
      canvas.width = anchoFinal;
      canvas.height = altoFinal;

      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("El navegador no pudo crear el lienzo de la imagen.");

      const equipoEstilos: Record<string, {
        inicio: string; medio: string; final: string; borde: string; brillo: string; texto: string; textoSuave: string;
      }> = {
        Gladiadores: {
          inicio: "#052e16", medio: "#166534", final: "#16a34a",
          borde: "#4ade80", brillo: "rgba(134,239,172,0.18)",
          texto: "#ffffff", textoSuave: "#dcfce7",
        },
        Vikingos: {
          inicio: "#3b0764", medio: "#6b21a8", final: "#9333ea",
          borde: "#c084fc", brillo: "rgba(216,180,254,0.18)",
          texto: "#ffffff", textoSuave: "#f3e8ff",
        },
        Titanes: {
          inicio: "#450a0a", medio: "#991b1b", final: "#dc2626",
          borde: "#f87171", brillo: "rgba(252,165,165,0.18)",
          texto: "#ffffff", textoSuave: "#fee2e2",
        },
        Espartanos: {
          inicio: "#a16207", medio: "#eab308", final: "#fde047",
          borde: "#fde047", brillo: "rgba(255,255,255,0.23)",
          texto: "#0f172a", textoSuave: "#1e293b",
        },
      };
      // LIBAVIME conserva sus estilos; las demás ligas usan el color de cada equipo.
      const propioCanvas =
        liga.slug === LIGA_HISTORICA && equipoEstilos[equipo.nombre]
          ? null
          : estiloDeEquipo(colorDeEquipo(equipos.find((e) => e.nombre === equipo.nombre) ?? { nombre: equipo.nombre }));
      const estilo = propioCanvas
        ? {
            inicio: propioCanvas.oscuro, medio: propioCanvas.color, final: propioCanvas.borde,
            borde: propioCanvas.borde, brillo: "rgba(255,255,255,0.18)",
            texto: propioCanvas.texto, textoSuave: propioCanvas.texto === "#ffffff" ? "rgba(255,255,255,0.85)" : "#1e293b",
          }
        : equipoEstilos[equipo.nombre];
      const primero = indice === 0;

      const redondear = (
        contexto: CanvasRenderingContext2D,
        x: number, y: number, ancho: number, alto: number, radio: number
      ) => {
        const r = Math.min(radio, ancho / 2, alto / 2);
        contexto.beginPath();
        contexto.moveTo(x + r, y);
        contexto.lineTo(x + ancho - r, y);
        contexto.arcTo(x + ancho, y, x + ancho, y + r, r);
        contexto.lineTo(x + ancho, y + alto - r);
        contexto.arcTo(x + ancho, y + alto, x + ancho - r, y + alto, r);
        contexto.lineTo(x + r, y + alto);
        contexto.arcTo(x, y + alto, x, y + alto - r, r);
        contexto.lineTo(x, y + r);
        contexto.arcTo(x, y, x + r, y, r);
        contexto.closePath();
      };

      const dibujarTextoAjustado = (
        contexto: CanvasRenderingContext2D,
        texto: string,
        x: number,
        y: number,
        anchoMaximo: number,
        tamano: number,
        minimo: number,
        color: string,
        peso = 900
      ) => {
        let tamanoActual = tamano;
        contexto.textAlign = "center";
        contexto.textBaseline = "middle";
        contexto.fillStyle = color;
        contexto.font = peso + " " + tamanoActual + "px Arial, Helvetica, sans-serif";
        while (contexto.measureText(texto).width > anchoMaximo && tamanoActual > minimo) {
          tamanoActual -= 2;
          contexto.font = peso + " " + tamanoActual + "px Arial, Helvetica, sans-serif";
        }
        contexto.fillText(texto, x, y, anchoMaximo);
      };

      const dibujarImagenContain = (
        contexto: CanvasRenderingContext2D,
        imagen: HTMLImageElement,
        x: number,
        y: number,
        ancho: number,
        alto: number
      ) => {
        const escala = Math.min(ancho / imagen.naturalWidth, alto / imagen.naturalHeight);
        const w = imagen.naturalWidth * escala;
        const h = imagen.naturalHeight * escala;
        contexto.drawImage(imagen, x + (ancho - w) / 2, y + (alto - h) / 2, w, h);
      };

      const dibujarImagenCoverCircular = (
        contexto: CanvasRenderingContext2D,
        imagen: HTMLImageElement,
        x: number,
        y: number,
        diametro: number
      ) => {
        const origenW = imagen.naturalWidth;
        const origenH = imagen.naturalHeight;
        let sx = 0, sy = 0, sw = origenW, sh = origenH;

        if (origenW > origenH) {
          sw = origenH;
          sx = (origenW - sw) / 2;
        } else {
          sh = origenW;
          sy = (origenH - sh) * 0.38;
        }

        contexto.save();
        contexto.beginPath();
        contexto.arc(x + diametro / 2, y + diametro / 2, diametro / 2, 0, Math.PI * 2);
        contexto.clip();
        contexto.drawImage(imagen, sx, sy, sw, sh, x, y, diametro, diametro);
        contexto.restore();
      };

      // Fondo vertical final.
      const fondo = ctx.createLinearGradient(0, 0, anchoFinal, altoFinal);
      fondo.addColorStop(0, "#061326");
      fondo.addColorStop(0.52, "#102b4a");
      fondo.addColorStop(1, "#07182d");
      ctx.fillStyle = fondo;
      ctx.fillRect(0, 0, anchoFinal, altoFinal);

      const brilloAzul = ctx.createRadialGradient(110, 150, 8, 110, 150, 390);
      brilloAzul.addColorStop(0, "rgba(59,130,246,0.32)");
      brilloAzul.addColorStop(1, "rgba(59,130,246,0)");
      ctx.fillStyle = brilloAzul;
      ctx.fillRect(0, 0, anchoFinal, altoFinal);

      const brilloDorado = ctx.createRadialGradient(970, altoFinal - 120, 8, 970, altoFinal - 120, 380);
      brilloDorado.addColorStop(0, "rgba(234,179,8,0.22)");
      brilloDorado.addColorStop(1, "rgba(234,179,8,0)");
      ctx.fillStyle = brilloDorado;
      ctx.fillRect(0, 0, anchoFinal, altoFinal);

      // Ficha con proporciones equivalentes a la tarjeta de la página.
      const tarjetaCanvas = document.createElement("canvas");
      tarjetaCanvas.width = 900;
      tarjetaCanvas.height = 1420;
      const ficha = tarjetaCanvas.getContext("2d");
      if (!ficha) throw new Error("No se pudo preparar el diseño de la ficha.");

      const degradadoFicha = ficha.createLinearGradient(0, 0, 900, 1420);
      degradadoFicha.addColorStop(0, estilo.inicio);
      degradadoFicha.addColorStop(0.52, estilo.medio);
      degradadoFicha.addColorStop(1, estilo.final);
      redondear(ficha, 5, 5, 890, 1410, 42);
      ficha.fillStyle = degradadoFicha;
      ficha.fill();

      ficha.save();
      redondear(ficha, 5, 5, 890, 1410, 42);
      ficha.clip();

      const brilloFicha1 = ficha.createRadialGradient(790, 140, 10, 790, 140, 330);
      brilloFicha1.addColorStop(0, estilo.brillo);
      brilloFicha1.addColorStop(1, "rgba(255,255,255,0)");
      ficha.fillStyle = brilloFicha1;
      ficha.fillRect(0, 0, 900, 1420);

      const brilloFicha2 = ficha.createRadialGradient(100, 1260, 10, 100, 1260, 350);
      brilloFicha2.addColorStop(0, estilo.brillo);
      brilloFicha2.addColorStop(1, "rgba(255,255,255,0)");
      ficha.fillStyle = brilloFicha2;
      ficha.fillRect(0, 0, 900, 1420);
      ficha.restore();

      ficha.strokeStyle = estilo.borde;
      ficha.lineWidth = 8;
      redondear(ficha, 5, 5, 890, 1410, 42);
      ficha.stroke();

      // Escudo y encabezado.
      redondear(ficha, 58, 58, 132, 132, 22);
      ficha.fillStyle = "#ffffff";
      ficha.shadowColor = "rgba(0,0,0,0.22)";
      ficha.shadowBlur = 18;
      ficha.shadowOffsetY = 7;
      ficha.fill();
      ficha.shadowColor = "transparent";
      ficha.shadowBlur = 0;
      ficha.shadowOffsetY = 0;
      ficha.save();
      redondear(ficha, 72, 72, 104, 104, 14);
      ficha.clip();
      dibujarImagenContain(ficha, logo, 74, 74, 100, 100);
      ficha.restore();

      ficha.textAlign = "left";
      ficha.textBaseline = "middle";
      ficha.fillStyle = estilo.textoSuave;
      ficha.font = "900 28px Arial, Helvetica, sans-serif";
      ficha.fillText(`${nombreLiga} ${temporada}`, 220, 91);
      ficha.fillStyle = estilo.texto;
      ficha.font = "900 38px Arial, Helvetica, sans-serif";
      ficha.fillText(String(equipo.nombre || "").toUpperCase(), 220, 145, 390);

      // Etiqueta de posición.
      redondear(ficha, 660, 82, 185, 66, 34);
      ficha.fillStyle = primero ? "#fde047" : "#ffffff";
      ficha.shadowColor = "rgba(0,0,0,0.2)";
      ficha.shadowBlur = 14;
      ficha.shadowOffsetY = 5;
      ficha.fill();
      ficha.shadowColor = "transparent";
      ficha.shadowBlur = 0;
      ficha.shadowOffsetY = 0;
      ficha.fillStyle = primero ? "#713f12" : "#0f172a";
      ficha.font = "900 28px Arial, Helvetica, sans-serif";
      ficha.textAlign = "center";
      ficha.fillText(primero ? "TOP 1" : "TOP 2", 752, 116);

      // Fotografía: recorte circular y encuadre vertical.
      const fotoX = 235, fotoY = 270, fotoD = 430;
      ficha.beginPath();
      ficha.arc(450, fotoY + fotoD / 2, fotoD / 2 + 9, 0, Math.PI * 2);
      ficha.fillStyle = primero ? "#fde047" : "rgba(255,255,255,0.86)";
      ficha.shadowColor = "rgba(0,0,0,0.28)";
      ficha.shadowBlur = 24;
      ficha.shadowOffsetY = 10;
      ficha.fill();
      ficha.shadowColor = "transparent";
      ficha.shadowBlur = 0;
      ficha.shadowOffsetY = 0;
      dibujarImagenCoverCircular(ficha, foto, fotoX, fotoY, fotoD);

      // Nombre del jugador.
      ficha.fillStyle = estilo.textoSuave;
      ficha.font = "900 23px Arial, Helvetica, sans-serif";
      ficha.textAlign = "center";
      ficha.fillText("JUGADOR DESTACADO DE LA JORNADA", 450, 770);
      dibujarTextoAjustado(
        ficha,
        String(jugador.nombre || "JUGADOR").toUpperCase(),
        450, 842, 820, 58, 34, estilo.texto
      );
      ficha.beginPath();
      ficha.moveTo(410, 895);
      ficha.lineTo(490, 895);
      ficha.lineWidth = 8;
      ficha.lineCap = "round";
      ficha.strokeStyle = "#fde047";
      ficha.stroke();

      // Estadísticas del partido.
      const estadisticas = [
        { label: "PUNTOS", value: Number(jugador.puntosPartido || 0), color: "#1d4ed8" },
        { label: "REBOTES", value: Number(jugador.rebotesPartido || 0), color: "#15803d" },
        { label: "ASISTENCIAS", value: Number(jugador.asistenciasPartido || 0), color: "#c2410c" },
      ];
      const statX = [55, 335, 615];
      estadisticas.forEach((stat, i) => {
        redondear(ficha, statX[i], 965, 230, 170, 26);
        ficha.fillStyle = "rgba(255,255,255,0.94)";
        ficha.shadowColor = "rgba(0,0,0,0.16)";
        ficha.shadowBlur = 16;
        ficha.shadowOffsetY = 6;
        ficha.fill();
        ficha.shadowColor = "transparent";
        ficha.shadowBlur = 0;
        ficha.shadowOffsetY = 0;
        ficha.fillStyle = stat.color;
        ficha.font = "900 23px Arial, Helvetica, sans-serif";
        ficha.textAlign = "center";
        ficha.fillText(stat.label, statX[i] + 115, 1015);
        ficha.fillStyle = "#020617";
        ficha.font = "900 70px Arial, Helvetica, sans-serif";
        ficha.fillText(String(stat.value), statX[i] + 115, 1080);
      });

      // Pie y crédito de la ficha.
      ficha.beginPath();
      ficha.moveTo(58, 1190);
      ficha.lineTo(842, 1190);
      ficha.lineWidth = 2;
      ficha.strokeStyle = estilo.texto !== "#ffffff" ? "rgba(15,23,42,0.28)" : "rgba(255,255,255,0.38)";
      ficha.stroke();
      ficha.textAlign = "center";
      ficha.fillStyle = estilo.textoSuave;
      ficha.font = "900 20px Arial, Helvetica, sans-serif";
      ficha.fillText(liga.nombre.toUpperCase(), 450, 1245);
      ficha.font = "700 19px Arial, Helvetica, sans-serif";
      ficha.fillText(`TORNEO ${nombreLiga} ${temporada}`, 450, 1290);
      ficha.font = "700 18px Arial, Helvetica, sans-serif";
      ficha.fillText("Diseñado y desarrollado por Emmi de la Cruz", 450, 1345);

      // Ajuste del mismo diseño a Feed o Story.
      const margenHorizontal = 64;
      const margenVertical = esHistoria ? 170 : 120;
      const escala = Math.min(
        (anchoFinal - margenHorizontal * 2) / tarjetaCanvas.width,
        (altoFinal - margenVertical * 2) / tarjetaCanvas.height
      );
      const anchoTarjeta = tarjetaCanvas.width * escala;
      const altoTarjeta = tarjetaCanvas.height * escala;
      const xTarjeta = (anchoFinal - anchoTarjeta) / 2;
      const yTarjeta = (altoFinal - altoTarjeta) / 2;

      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.42)";
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 14;
      ctx.drawImage(tarjetaCanvas, xTarjeta, yTarjeta, anchoTarjeta, altoTarjeta);
      ctx.restore();

      const archivo = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("El navegador no pudo crear el archivo PNG."));
        }, "image/png");
      });

      if (archivo.size < 10_000) {
        throw new Error("El PNG generado quedó demasiado pequeño.");
      }

      const limpiarNombre = (valor: string | null) =>
        String(valor ?? "")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-zA-Z0-9]+/g, "_")
          .replace(/^_|_$/g, "") || "liga";

      const nombreArchivo = prefijoArchivo + "_" + limpiarNombre(equipo.nombre) + "_" +
        limpiarNombre(jugador.nombre) + "_" +
        (esHistoria ? "Historia_1080x1920" : "Feed_1080x1350") + ".png";

      await guardarArchivo(archivo, nombreArchivo, "image/png");
    } catch (error) {
      console.error("Error generando tarjeta del jugador:", error);
      const mensaje = error instanceof Error ? error.message : "Error desconocido";
      alert("No se pudo descargar la ficha completa. " + mensaje);
    } finally {
      setJugadorExportandoId(null);
    }
  }

  if (cargando) {
    return (
      <>
        <Navbar />

        <main className="min-h-screen bg-fondo flex items-center justify-center">
          <p role="status" className="text-xl font-bold text-tinta">
            Cargando estadísticas…
          </p>
        </main>
      </>
    );
  }

  return (
    <>
      <Navbar />

      <main className="min-h-screen bg-fondo">
        <div className="max-w-6xl mx-auto px-4 py-6 md:py-10">

          {/* TÍTULO */}

          <TituloPagina>
            <BarChart3 size={22} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />Estadísticas {nombreLiga}
          </TituloPagina>

          <div className="flex flex-wrap gap-3 mb-8">
            <button type="button" onClick={() => setFaseSeleccionada("serie_regular")} className={`rounded-xl px-6 py-3 font-bold transition ${faseSeleccionada === "serie_regular" ? "bg-liga text-liga-texto" : "bg-superficie text-liga border border-linea"}`}>
              Serie Regular
            </button>
            <button type="button" onClick={() => setFaseSeleccionada("finales")} className={`rounded-xl px-6 py-3 font-bold transition ${faseSeleccionada === "finales" ? "bg-liga text-liga-texto" : "bg-superficie text-liga border border-linea"}`}>
              Finales
            </button>
          </div>


          <div className="mb-8 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setVistaSeleccionada("estadisticas")}
              className={`rounded-xl px-6 py-3 font-bold transition ${vistaSeleccionada === "estadisticas" ? "bg-liga text-liga-texto" : "bg-superficie text-liga border border-linea"}`}
            >
              <BarChart3 size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />Estadísticas y lideratos
            </button>
            <button
              type="button"
              onClick={() => setVistaSeleccionada("destacados")}
              className={`rounded-xl px-6 py-3 font-bold transition ${vistaSeleccionada === "destacados" ? "bg-liga text-liga-texto" : "bg-superficie text-liga border border-linea"}`}
            >
              <Star size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />Jugadores destacados
            </button>
            <button
              type="button"
              onClick={() => {
                setVistaSeleccionada("quintetos");
                setFaseSeleccionada("serie_regular");
              }}
              className={`rounded-xl px-6 py-3 font-bold transition ${vistaSeleccionada === "quintetos" ? "bg-liga text-liga-texto" : "bg-superficie text-liga border border-linea"}`}
            >
              <Trophy size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />Mejores quintetos
            </button>
          </div>

          {vistaSeleccionada === "quintetos" ? (
            <TopQuintetosPromedios
              jugadores={jugadores}
              partidosPorEquipo={partidosPorEquipo}
              nombreLiga={nombreLiga}
              temporada={temporada}
              fase={faseSeleccionada === "finales" ? "Finales" : "Serie regular"}
              logo={logoDeLiga}
              equipos={equipos
                .filter((e) => e.activo !== false)
                .map((e) => ({ id: e.id, nombre: e.nombre, logo: e.logo, color: colorDeEquipo(e) }))}
            />
          ) : vistaSeleccionada === "destacados" ? (
            <section className="mt-2 mb-10">
              <div className="max-w-7xl mx-auto px-1 sm:px-2">
                <div className="text-center mb-8 md:mb-10">
                  <div className="inline-flex items-center gap-3">
                    <CircleDot size={44} aria-hidden="true" />
                    <h2 className="text-xl md:text-2xl font-extrabold tracking-tight text-tinta">
                      Jugadores destacados
                    </h2>
                  </div>
                  <p className="mt-3 text-sm sm:text-base font-semibold text-tenue">
                    {faseSeleccionada === "finales" ? "Finales" : "Serie Regular"} · Los dos mejores anotadores de cada equipo, organizados por jornada
                  </p>
                  <div className="mx-auto mt-4 h-1 w-24 rounded-full bg-liga" />
                <div className="mx-auto mt-6 max-w-xl rounded-xl border border-linea bg-superficie p-4 text-left">
                  <label className="mb-2 block text-sm font-black tracking-wide text-tinta">
                    Seleccionar jornada
                  </label>
                  <select
                    value={jornadaActual?.fecha ?? ""}
                    onChange={(evento) => setJornadaSeleccionada(evento.target.value)}
                    className="w-full rounded-xl border border-linea-fuerte bg-superficie px-4 py-3 font-bold text-tinta outline-none focus:border-liga"
                  >
                    {jornadasDestacados.map((jornada) => (
                      <option key={jornada.fecha} value={jornada.fecha}>
                        Jornada {jornada.numero} · {jornada.fecha.split("-").reverse().join("/")}
                      </option>
                    ))}
                  </select>
                  <p className="mt-2 text-xs text-tenue">
                    {jornadaActual?.cruces?.join(" · ")}
                  </p>
                </div>
                </div>


                {jornadaActual && jornadaActual.equipos.length > 0 ? (
                  <div className="space-y-10">
                    <div className="text-center">
                      <p className="text-xl font-black uppercase tracking-wide text-tinta">
                        JORNADA {jornadaActual.numero}
                      </p>
                      <p className="text-sm font-semibold text-tenue">
                        {jornadaActual.fecha.split("-").reverse().join("/")}
                      </p>
                    </div>
                    {jornadaActual.equipos.map((equipo) => {
                      const colores: Record<string, { fondo: string; borde: string; brillo: string; texto: string; textoSuave: string }> = {
                        Gladiadores: {
                          fondo: "from-green-950 via-green-800 to-green-600",
                          borde: "border-green-400",
                          brillo: "bg-green-300/25",
                          texto: "text-white",
                          textoSuave: "text-green-100",
                        },
                        Vikingos: {
                          fondo: "from-purple-950 via-purple-800 to-purple-600",
                          borde: "border-purple-400",
                          brillo: "bg-purple-300/25",
                          texto: "text-white",
                          textoSuave: "text-purple-100",
                        },
                        Titanes: {
                          fondo: "from-red-950 via-red-800 to-red-600",
                          borde: "border-red-400",
                          brillo: "bg-red-300/25",
                          texto: "text-white",
                          textoSuave: "text-red-100",
                        },
                        Espartanos: {
                          fondo: "from-yellow-700 via-yellow-500 to-yellow-300",
                          borde: "border-yellow-300",
                          brillo: "bg-white/25",
                          texto: "text-slate-950",
                          textoSuave: "text-slate-800",
                        },
                      };
                      const propio =
                        liga.slug === LIGA_HISTORICA && colores[equipo.nombre]
                          ? null
                          : estiloDeEquipo(colorDeEquipo(equipos.find((e) => e.nombre === equipo.nombre) ?? { nombre: equipo.nombre }));
                      const textoOscuro = propio ? propio.texto !== "#ffffff" : equipo.nombre === "Espartanos";
                      const color = (!propio && colores[equipo.nombre]) || {
                        fondo: "",
                        borde: "",
                        brillo: "bg-white/20",
                        texto: textoOscuro ? "text-slate-950" : "text-white",
                        textoSuave: textoOscuro ? "text-slate-800" : "text-white/85",
                      };

                      return (
                        <section key={equipo.nombre}>
                          <div className="mb-5 flex flex-col items-center justify-center gap-2 text-center sm:flex-row sm:gap-4">
                            <div className="relative h-12 w-12 overflow-hidden rounded-xl bg-white p-1 shadow">
                              <Image
                                src={equipo.logo}
                                alt={equipo.nombre}
                                fill
                                sizes="48px"
                                className="object-contain p-1"
                              />
                            </div>
                            <div>
                              <h3 className="text-xl md:text-2xl font-extrabold uppercase tracking-wide text-tinta">
                                {equipo.nombre}
                              </h3>
                              <p className="text-xs font-bold uppercase tracking-widest text-tenue">
                                Dos jugadores destacados · Tarjetas individuales
                              </p>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-2">
                            {equipo.jugadoresDestacados.map((jugador, index: number) => {
                              const fotoJugador =
                                jugador.foto &&
                                (jugador.foto.startsWith("http") || jugador.foto.startsWith("/"))
                                  ? jugador.foto
                                  : logoDeLiga;
                              const primero = index === 0;
                              const tarjetaId = `${jornadaActual.fecha}-${equipo.slug ?? equipo.nombre}-${jugador.id}`;

                              return (
                                <div key={tarjetaId} className="mx-auto w-full max-w-[430px]">
                                  {/* DISEÑO INDIVIDUAL: solo aparece un jugador por tarjeta. */}
                                  <div
                                    ref={(nodo) => {
                                      tarjetasDestacadosRef.current[tarjetaId] = nodo;
                                    }}
                                    className={`relative isolate overflow-hidden rounded-[2rem] border-2 ${color.borde} bg-gradient-to-br ${color.fondo} px-6 py-7 shadow-2xl`}
                                    style={propio ? { backgroundImage: propio.degradado, borderColor: propio.borde } : undefined}
                                  >
                                    <div className={`pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full ${color.brillo} blur-3xl`} />
                                    <div className={`pointer-events-none absolute -bottom-16 -left-12 h-52 w-52 rounded-full ${color.brillo} blur-3xl`} />

                                    <div className="relative">
                                      <div className="flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-3">
                                          <div className="relative h-14 w-14 overflow-hidden rounded-xl bg-white p-1.5 shadow-lg">
                                            <Image
                                              src={equipo.logo}
                                              alt={equipo.nombre}
                                              fill
                                              sizes="56px"
                                              className="object-contain p-1.5"
                                            />
                                          </div>
                                          <div>
                                            <p className={`text-[10px] font-black uppercase tracking-[0.25em] ${color.textoSuave}`}>
                                              {nombreLiga} {temporada}
                                            </p>
                                            <p className={`mt-1 text-sm font-black uppercase tracking-wider ${color.texto}`}>
                                              {equipo.nombre}
                                            </p>
                                          </div>
                                        </div>

                                        <div className={`rounded-full px-4 py-2 text-xs font-black shadow-lg ${primero ? "bg-yellow-300 text-yellow-950" : "bg-white text-slate-900"}`}>
                                          {primero ? "🥇 TOP 1" : "🥈 TOP 2"}
                                        </div>
                                      </div>

                                      <div className="mt-7 flex justify-center">
                                        <div className={`relative h-52 w-52 overflow-hidden rounded-full border-[6px] ${primero ? "border-yellow-300" : "border-white/80"} bg-white/20 shadow-2xl`}>
                                          <Image
                                            src={fotoJugador}
                                            unoptimized
                                            crossOrigin="anonymous"
                                            alt={jugador.nombre || `Jugador ${nombreLiga}`}
                                            fill
                                            sizes="208px"
                                            className={`object-cover ${primero ? "scale-[1.38] object-[center_38%]" : "scale-[1.32] object-[center_38%]"}`}
                                          />
                                        </div>
                                      </div>

                                      <div className="mt-6 text-center">
                                        <p className={`text-[10px] font-black uppercase tracking-[0.28em] ${color.textoSuave}`}>
                                          JUGADOR DESTACADO DE LA JORNADA
                                        </p>
                                        <h4 className={`mt-2 text-2xl font-black leading-tight md:text-3xl ${color.texto}`}>
                                          {jugador.nombre}
                                        </h4>
                                        <div className="mx-auto mt-3 h-1 w-20 rounded-full bg-yellow-300" />
                                      </div>

                                      <div className="mt-7 grid grid-cols-3 gap-3">
                                        {[
                                          { label: "PUNTOS", corto: "PTS", valor: Number(jugador.puntosPartido || 0), color: "text-liga" },
                                          { label: "REBOTES", corto: "REB", valor: Number(jugador.rebotesPartido || 0), color: "text-green-700" },
                                          { label: "ASISTENCIAS", corto: "AST", valor: Number(jugador.asistenciasPartido || 0), color: "text-orange-700" },
                                        ].map((estadistica) => (
                                          <div key={estadistica.corto} className="flex min-h-[92px] flex-col items-center justify-center rounded-2xl bg-white/90 px-2 py-3 text-center shadow-lg">
                                            <p className={`text-[9px] font-black tracking-wide sm:text-[10px] ${estadistica.color}`}>
                                              {estadistica.label}
                                            </p>
                                            <p className={`mt-2 text-3xl font-black leading-none text-slate-950 sm:text-4xl`}>
                                              {estadistica.valor}
                                            </p>
                                          </div>
                                        ))}
                                      </div>

                                      <div className={`mt-7 border-t pt-4 text-center ${textoOscuro ? "border-black/20" : "border-white/30"}`}>
                                        <p className={`text-[10px] font-black uppercase tracking-[0.25em] ${color.textoSuave}`}>
                                          {liga.nombre.toUpperCase()}
                                        </p>
                                        <p className={`mt-1 text-[9px] font-semibold ${color.textoSuave}`}>
                                          TORNEO {nombreLiga} {temporada}
                                        </p>
                                        <p className={`mt-2 text-[9px] font-bold tracking-wide ${color.textoSuave}`}>
                                          Diseñado y desarrollado por Emmi de la Cruz
                                        </p>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="mt-3 grid grid-cols-1 gap-2">
                                    <button
                                      type="button"
                                      onClick={() => descargarTarjetaDestacada(jugador, equipo, index, jornadaActual.fecha, "story")}
                                      disabled={jugadorExportandoId !== null}
                                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-liga px-5 py-3 text-sm font-black text-liga-texto shadow-lg transition hover:brightness-110 disabled:cursor-wait disabled:opacity-60"
                                    >
                                      {jugadorExportandoId === `${tarjetaId}:story`
                                        ? "GENERANDO HISTORIA..."
                                        : <><Download size={16} aria-hidden="true" />DESCARGAR HISTORIA (1080 × 1920)</>}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => descargarTarjetaDestacada(jugador, equipo, index, jornadaActual.fecha, "feed")}
                                      disabled={jugadorExportandoId !== null}
                                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-liga bg-superficie px-5 py-3 text-sm font-black text-liga shadow transition hover:bg-liga-suave disabled:cursor-wait disabled:opacity-60"
                                    >
                                      {jugadorExportandoId === `${tarjetaId}:feed`
                                        ? "GENERANDO PUBLICACIÓN..."
                                        : <><Camera size={16} aria-hidden="true" />DESCARGAR FEED (1080 × 1350)</>}
                                    </button>
                                    {usuarioAutenticado && (
                                      <Link
                                        href={ruta(`/admin/instagram?tipo=destacados&fecha=${encodeURIComponent(jornadaActual.fecha)}&jugador=${encodeURIComponent(String(jugador.id))}&individual=1&formato=post`)}
                                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400 bg-amber-50 px-5 py-3 text-sm font-black text-amber-950 shadow transition hover:bg-amber-100"
                                      >
                                        <Palette size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />EDITAR FOTO Y ENCUADRE
                                      </Link>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </section>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl border border-linea bg-superficie p-10 text-center">
                    <p className="text-lg font-black text-tinta">Todavía no hay jornadas con jugadores destacados para esta fase.</p>
                    <p className="mt-2 text-sm text-tenue">Las jornadas aparecerán cuando existan partidos finalizados con estadísticas registradas.</p>
                  </div>
                )}
              </div>
            </section>
          ) : (
            <>
          {/* MENSAJE DE ERROR */}

          {errorCarga && (
            <div className="mb-6 bg-superficie border border-error text-error p-4 rounded-xl text-center font-medium" role="alert">
              {errorCarga}
            </div>
          )}

          {/* ESTADÍSTICAS DE LOS JUGADORES */}

          <section className="mb-10">

            <div className="text-center mb-6">
              <h2 className="text-xl md:text-2xl font-extrabold text-tinta">
                <CircleDot size={22} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />Estadísticas de Jugadores — {faseSeleccionada === "finales" ? "Finales" : "Serie Regular"}
              </h2>
              <button
  type="button"
  onClick={exportarPDF}
  disabled={jugadoresOrdenados.length === 0}
  className="
    mt-4
    inline-flex
    items-center
    justify-center
    gap-2
    rounded-xl
    bg-liga
    px-6
    py-3
    font-bold
    text-liga-texto
    transition
    hover:opacity-90
    disabled:cursor-not-allowed
    disabled:opacity-50
  "
>
  <FileText size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />Exportar estadísticas en PDF
</button>

              <p className="text-tenue mt-2">
                Ranking completo de{" "}
                {jugadoresOrdenados.length} jugadores
                {" "}de {nombreLiga}
              </p>

              <p className="text-sm text-tenue mt-1">
                Desplázate para ver todos los jugadores
              </p>
            </div>

            {jugadoresOrdenados.length > 0 ? (

              <div className="bg-superficie border border-linea rounded-xl overflow-hidden">

                <div
                  className="
                    max-h-[650px]
                    md:max-h-[720px]
                    overflow-auto
                  "
                >

                  <table className="w-full min-w-[900px] text-left">

                    <thead className="sticky top-0 z-20">

                      <tr className="bg-superficie text-tenue text-xs font-semibold border-b border-linea-fuerte shadow-[0_1px_0_var(--color-linea-fuerte)]">

                        <th scope="col" className="p-4 text-center whitespace-nowrap">
                          Pos
                        </th>

                        <th scope="col" className="p-4 whitespace-nowrap">
                          Jugador
                        </th>

                        <th scope="col" className="p-4 whitespace-nowrap">
                          Equipo
                        </th>

                        <th scope="col" className="p-4 text-right whitespace-nowrap">
                          JJ
                        </th>

                        <th scope="col" className="p-4 text-right whitespace-nowrap">
                          PTS
                        </th>

                        <th scope="col" className="p-4 text-right whitespace-nowrap">
                          PPG
                        </th>

                        <th scope="col" className="p-4 text-right whitespace-nowrap">
                          REB
                        </th>

                        <th scope="col" className="p-4 text-right whitespace-nowrap">
                          RPG
                        </th>

                        <th scope="col" className="p-4 text-right whitespace-nowrap">
                          AST
                        </th>

                        <th scope="col" className="p-4 text-right whitespace-nowrap">
                          APG
                        </th>

                        {hayTiros && <th scope="col" className="p-4 text-right whitespace-nowrap">TC</th>}
                        {hayTiros && <th scope="col" className="p-4 text-right whitespace-nowrap">TC%</th>}
                        {hayFaltas && <th scope="col" className="p-4 text-right whitespace-nowrap">FPG</th>}
                      </tr>

                    </thead>

                    <tbody>

                      {jugadoresOrdenados.map(
                        (jugador, index) => {
                          const foto =
                            jugador.foto &&
                            (
                              jugador.foto.startsWith("http") ||
                              jugador.foto.startsWith("/")
                            )
                              ? jugador.foto
                              : logoDeLiga;

                          const hrefJugador =
                            jugador.slug
                              ? ruta(`/jugadores/${jugador.slug}`)
                              : "#";

                          return (
                            <tr
                              key={
                                jugador.id ??
                                `${jugador.nombre}-${index}`
                              }
                              className="
                                border-b border-linea
                                last:border-b-0
                                hover:bg-liga-suave
                                transition
                              "
                            >

                              {/* POSICIÓN */}

                              <td className="p-4 text-center font-black text-tinta text-lg">

                                {index === 0
                                  ? "🥇"
                                  : index === 1
                                  ? "🥈"
                                  : index === 2
                                  ? "🥉"
                                  : index + 1}

                              </td>

                              {/* JUGADOR */}

                              <td className="p-4">

                                {jugador.slug ? (

                                  <Link
                                    href={hrefJugador}
                                    className="
                                      flex
                                      items-center
                                      gap-3
                                      font-bold
                                      text-tinta
                                      hover:text-liga
                                      transition
                                    "
                                  >

                                    {/* FOTO DEL JUGADOR */}
<div
  className="
    relative
    h-20
    w-20
    min-h-20
    min-w-20
    shrink-0
    overflow-hidden
    rounded-full
    border-4
    border-liga
    bg-superficie
  "
>
  <Image
    src={foto}
    unoptimized
    alt={
      jugador.nombre ??
      `Jugador ${nombreLiga}`
    }
    fill
    sizes="80px"
    className="object-cover"
    style={{
      transform: "scale(1.45)",
      transformOrigin: "center center",
      objectPosition: "50% 20%",
    }}
  />
</div>

                                    <span className="whitespace-nowrap">
                                      {jugador.nombre}
                                    </span>

                                  </Link>

                                ) : (

                                  <div
                                    className="
                                      flex
                                      items-center
                                      gap-3
                                      font-bold
                                      text-tinta
                                    "
                                  >

  {/* FOTO DEL JUGADOR */}
<div
  className="
    relative
    h-20
    w-20
    min-h-20
    min-w-20
    shrink-0
    overflow-hidden
    rounded-full
    border-4
    border-liga
    bg-superficie
  "
>
  <Image
    src={foto}
    unoptimized
    alt={
      jugador.nombre ??
      `Jugador ${nombreLiga}`
    }
    fill
    sizes="80px"
    className="object-cover"
    style={{
      transform: "scale(2.2)",
      transformOrigin: "center center",
      objectPosition: "50% 32%",
    }}
  />
</div>
                                    <span className="whitespace-nowrap">
                                      {jugador.nombre}
                                    </span>

                                  </div>

                                )}

                              </td>

                              {/* EQUIPO */}

                              <td className="p-4 text-tenue font-medium whitespace-nowrap">

                                {jugador.equipo || "—"}

                              </td>

                              {/* JJ */}

                              <td className="p-4 text-right font-bold">

                                {jugador.partidosJugados}

                              </td>

                              {/* PUNTOS TOTALES */}

                              <td className="p-4 text-right font-bold">

                                {jugador.puntosTotales}

                              </td>

                              {/* PPG */}

                              <td className="p-4 text-right font-black text-tinta">

                                {Number(
                                  jugador.ppg ?? 0
                                ).toFixed(1)}

                              </td>

                              {/* REBOTES */}

                              <td className="p-4 text-right font-bold">

                                {jugador.rebotesTotales}

                              </td>

                              {/* RPG */}

                              <td className="p-4 text-right font-black text-tinta">

                                {Number(
                                  jugador.rpg ?? 0
                                ).toFixed(1)}

                              </td>

                              {/* ASISTENCIAS */}

                              <td className="p-4 text-right font-bold">

                                {jugador.asistenciasTotales}

                              </td>

                              {/* APG */}

                              <td className="p-4 text-right font-black text-tinta">

                                {Number(
                                  jugador.apg ?? 0
                                ).toFixed(1)}

                              </td>

                              {hayTiros && (
                                <td className="p-4 text-right font-bold tabular-nums">
                                  {Number(jugador.intentos) > 0 ? `${jugador.encestados}/${jugador.intentos}` : "—"}
                                </td>
                              )}
                              {hayTiros && (
                                <td className="p-4 text-right font-black text-tinta">
                                  {jugador.tcPct == null ? "—" : `${jugador.tcPct}%`}
                                </td>
                              )}
                              {hayFaltas && (
                                <td className="p-4 text-right font-black text-tinta">
                                  {Number(jugador.fpg ?? 0).toFixed(1)}
                                </td>
                              )}
                            </tr>
                          );
                        }
                      )}

                    </tbody>

                  </table>

                </div>

              </div>

            ) : (

              <div className="bg-superficie border border-linea rounded-xl p-8 text-center">

                <p className="text-xl font-bold text-tenue">
                  No hay jugadores registrados todavía.
                </p>

              </div>

            )}

            {/* LEYENDA */}

            <div className="mt-5 flex flex-wrap justify-center gap-3 text-sm font-medium text-tenue">

              <span>
                <CalendarDays size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />JJ: Partidos jugados
              </span>

              <span>•</span>

              <span>
                <CircleDot size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />PTS: Puntos totales
              </span>

              <span>•</span>

              <span>
                <Dumbbell size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />REB: Rebotes totales
              </span>

              <span>•</span>

              <span>
                <Target size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />AST: Asistencias totales
              </span>

              <span>•</span>

              <span>
                <BarChart3 size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />PPG / RPG / APG:
                {" "}Promedios por partido
              </span>
              {hayTiros && <span>•</span>}
              {hayTiros && <span><Target size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />TC: tiros de campo encestados/intentados · TC%: porcentaje</span>}
              {hayFaltas && <span>•</span>}
              {hayFaltas && <span><Flag size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />FPG: faltas por partido</span>}

            </div>

          </section>

          {/* ==========================================
              LIDERATOS COMPLETOS DE LA LIGA
          ========================================== */}

          <section className="mb-10">

            <div className="text-center mb-6">
              <h2 className="text-xl md:text-2xl font-extrabold text-tinta">
                <Trophy size={22} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />Lideratos de la Liga
              </h2>

              <p className="text-tenue mt-2">
                {jugadores.length > 0
                  ? `Los ${jugadores.length} jugadores ordenados del 1 al ${jugadores.length} en cada categoría`
                  : "Jugadores ordenados en cada categoría"}
              </p>

              <button
                type="button"
                onClick={exportarLideratosPDF}
                disabled={jugadores.length === 0}
                className="
                  mt-4
                  inline-flex
                  items-center
                  justify-center
                  gap-2
                  rounded-xl
                  bg-liga
                  px-6
                  py-3
                  font-bold
                  text-liga-texto
                  shadow-lg
                  transition
                  hover:opacity-90
                  disabled:cursor-not-allowed
                  disabled:opacity-50
                "
              >
                <FileText size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />Exportar lideratos en PDF
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

              {/* PUNTOS */}
              <div className="bg-superficie border border-linea rounded-xl overflow-hidden">
                <div className="bg-gradient-to-r from-red-700 to-red-500 p-5 text-white text-center">
                  <h3 className="text-xl md:text-2xl font-black">
                    <CircleDot size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />LÍDERES EN PUNTOS
                  </h3>
                  <p className="text-red-100 text-sm mt-1">
                    {jugadores.length > 0 ? `Ranking 1–${jugadores.length} · ` : "Ranking · "}PUNTOS TOTALES
                  </p>
                </div>

                <div className="max-h-[720px] overflow-y-auto">
                  {rankingPuntos.map((jugador, index) => {
                    const foto =
                      jugador.foto &&
                      (jugador.foto.startsWith("http") ||
                        jugador.foto.startsWith("/"))
                        ? jugador.foto
                        : logoDeLiga;

                    const contenido = (
                      <>
                        <div className="w-8 text-center font-black text-red-700">
                          {index === 0
                            ? "🥇"
                            : index === 1
                            ? "🥈"
                            : index === 2
                            ? "🥉"
                            : index + 1}
                        </div>

                        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full border-2 border-red-500 bg-white shadow">
                          <Image
                            src={foto}
                            unoptimized
                            alt={jugador.nombre ?? `Jugador ${nombreLiga}`}
                            fill
                            sizes="48px"
                            className="object-cover"
                            style={{
                              transform: "scale(1.45)",
                              transformOrigin: "center center",
                              objectPosition: "50% 46%",
                            }}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-tinta truncate">
                            {jugador.nombre}
                          </p>
                          <p className="text-xs text-tenue truncate">
                            {jugador.equipo ?? "Sin equipo"}
                          </p>
                        </div>

                        <div className="text-right">
                          <p className="text-xl font-black text-red-700">
                            {Number(jugador.puntosTotales ?? 0)}
                          </p>
                          <p className="text-xs font-bold text-tenue">
                            PTS
                          </p>
                        </div>
                      </>
                    );

                    return jugador.slug ? (
                      <Link
                        key={jugador.id ?? index}
                        href={ruta(`/jugadores/${jugador.slug}`)}
                        className="flex items-center gap-3 px-4 py-3 border-b border-linea hover:bg-red-50 transition"
                      >
                        {contenido}
                      </Link>
                    ) : (
                      <div
                        key={jugador.id ?? index}
                        className="flex items-center gap-3 px-4 py-3 border-b"
                      >
                        {contenido}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* REBOTES */}
              <div className="bg-superficie border border-linea rounded-xl overflow-hidden">
                <div className="bg-gradient-to-r from-purple-800 to-purple-500 p-5 text-white text-center">
                  <h3 className="text-xl md:text-2xl font-black">
                    <Dumbbell size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />LÍDERES EN REBOTES
                  </h3>
                  <p className="text-purple-100 text-sm mt-1">
                    {jugadores.length > 0 ? `Ranking 1–${jugadores.length} · ` : "Ranking · "}REBOTES TOTALES
                  </p>
                </div>

                <div className="max-h-[720px] overflow-y-auto">
                  {rankingRebotes.map((jugador, index) => {
                    const foto =
                      jugador.foto &&
                      (jugador.foto.startsWith("http") ||
                        jugador.foto.startsWith("/"))
                        ? jugador.foto
                        : logoDeLiga;

                    const contenido = (
                      <>
                        <div className="w-8 text-center font-black text-purple-700">
                          {index === 0
                            ? "🥇"
                            : index === 1
                            ? "🥈"
                            : index === 2
                            ? "🥉"
                            : index + 1}
                        </div>

                        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full border-2 border-purple-500 bg-white shadow">
                          <Image
                            src={foto}
                            unoptimized
                            alt={jugador.nombre ?? `Jugador ${nombreLiga}`}
                            fill
                            sizes="48px"
                            className="object-cover"
                            style={{
                              transform: "scale(1.45)",
                              transformOrigin: "center center",
                              objectPosition: "50% 46%",
                            }}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-tinta truncate">
                            {jugador.nombre}
                          </p>
                          <p className="text-xs text-tenue truncate">
                            {jugador.equipo ?? "Sin equipo"}
                          </p>
                        </div>

                        <div className="text-right">
                          <p className="text-xl font-black text-purple-700">
                            {Number(jugador.rebotesTotales ?? 0)}
                          </p>
                          <p className="text-xs font-bold text-tenue">
                            REB
                          </p>
                        </div>
                      </>
                    );

                    return jugador.slug ? (
                      <Link
                        key={jugador.id ?? index}
                        href={ruta(`/jugadores/${jugador.slug}`)}
                        className="flex items-center gap-3 px-4 py-3 border-b border-linea hover:bg-purple-50 transition"
                      >
                        {contenido}
                      </Link>
                    ) : (
                      <div
                        key={jugador.id ?? index}
                        className="flex items-center gap-3 px-4 py-3 border-b"
                      >
                        {contenido}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* ASISTENCIAS */}
              <div className="bg-superficie border border-linea rounded-xl overflow-hidden">
                <div className="bg-gradient-to-r from-yellow-600 to-yellow-400 p-5 text-white text-center">
                  <h3 className="text-xl md:text-2xl font-black">
                    <Target size={16} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />LÍDERES EN ASISTENCIAS
                  </h3>
                  <p className="text-yellow-100 text-sm mt-1">
                    {jugadores.length > 0 ? `Ranking 1–${jugadores.length} · ` : "Ranking · "}ASISTENCIAS TOTALES
                  </p>
                </div>

                <div className="max-h-[720px] overflow-y-auto">
                  {rankingAsistencias.map((jugador, index) => {
                    const foto =
                      jugador.foto &&
                      (jugador.foto.startsWith("http") ||
                        jugador.foto.startsWith("/"))
                        ? jugador.foto
                        : logoDeLiga;

                    const contenido = (
                      <>
                        <div className="w-8 text-center font-black text-yellow-700">
                          {index === 0
                            ? "🥇"
                            : index === 1
                            ? "🥈"
                            : index === 2
                            ? "🥉"
                            : index + 1}
                        </div>

                        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full border-2 border-yellow-500 bg-white shadow">
                          <Image
                            src={foto}
                            unoptimized
                            alt={jugador.nombre ?? `Jugador ${nombreLiga}`}
                            fill
                            sizes="48px"
                            className="object-cover"
                            style={{
                              transform: "scale(1.45)",
                              transformOrigin: "center center",
                              objectPosition: "50% 46%",
                            }}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-tinta truncate">
                            {jugador.nombre}
                          </p>
                          <p className="text-xs text-tenue truncate">
                            {jugador.equipo ?? "Sin equipo"}
                          </p>
                        </div>

                        <div className="text-right">
                          <p className="text-xl font-black text-yellow-700">
                            {Number(jugador.asistenciasTotales ?? 0)}
                          </p>
                          <p className="text-xs font-bold text-tenue">
                            AST
                          </p>
                        </div>
                      </>
                    );

                    return jugador.slug ? (
                      <Link
                        key={jugador.id ?? index}
                        href={ruta(`/jugadores/${jugador.slug}`)}
                        className="flex items-center gap-3 px-4 py-3 border-b border-linea hover:bg-yellow-50 transition"
                      >
                        {contenido}
                      </Link>
                    ) : (
                      <div
                        key={jugador.id ?? index}
                        className="flex items-center gap-3 px-4 py-3 border-b"
                      >
                        {contenido}
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>
          </section>



            </>
          )}

        </div>
      </main>
    </>
  );
}

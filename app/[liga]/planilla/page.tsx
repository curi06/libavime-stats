// app/planilla/page.tsx
"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  CheckCircle2,
  CircleDot,
  Flag,
  Loader2,
  Pencil,
  TriangleAlert,
  Undo2,
  WifiOff,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useLiga } from "@/app/components/LigaContext";
import { useModoApp } from "@/lib/modo-app";
import CompartirResultado from "@/app/components/CompartirResultado";
import { lideresPorEquipo, textoResultado } from "@/lib/compartir";
import { traerTodo } from "@/lib/paginar";
import { esErrorDePlan, traducirErrorPlan } from "@/lib/planes";
import { equipoDelPartido } from "@/lib/equipo-partido";
import { cargarEquiposDeTemporada, plantillaDeTemporada, type EquiposTemporada } from "@/lib/equipo-temporada";
import { esTemporadaAnterior } from "@/lib/liga";
import type { EstadisticaPartidoBD, JugadorBD } from "@/lib/tipos-db";

type Jugador = {
  id: number;
  nombre: string;
  numero: number | null;
  equipo: string | null;
  activo?: boolean;
};

type Partido = {
  id: number;
  equipo_local: string | null;
  equipo_visitante: string | null;
  fecha: string | null;
  hora: string | null;
  cancha: string | null;
  puntos_local: number | null;
  puntos_visitante: number | null;
  estado: string | null;
  temporada_id?: number | null;
};

type Estadistica = {
  jugador_id: number;
  puntos: number;
  rebotes: number;
  asistencias: number;
  faltas: number;
  flagrantes: number;
  tiros_encestados: number;
  tiros_fallados: number;
  estado: "jugó" | "no_jugo" | "lesionado";
  /** Equipo con el que jugó este partido. Lo rellena la base: solo se lee. */
  equipo?: string | null;
};

type Campo = keyof Pick<
  Estadistica,
  | "puntos"
  | "rebotes"
  | "asistencias"
  | "faltas"
  | "flagrantes"
  | "tiros_encestados"
  | "tiros_fallados"
>;

/** Una jugada puede cambiar varios campos a la vez (p. ej. +2 = 2 puntos y 1 tiro encestado). */
type Accion = {
  jugadorId: number;
  cambios: Partial<Record<Campo, number>>;
  etiqueta: string;
};

/** Botones de cada jugador. Al corregir, cada uno resta lo que su versión normal suma. */
type Boton = { clave: string; texto: string; cambios: Partial<Record<Campo, number>>; color: string; campo?: Campo };
const BOTONES: Boton[] = [
  { clave: "1", texto: "+1", cambios: { puntos: 1 }, color: "bg-blue-600 text-white" },
  { clave: "2", texto: "+2", cambios: { puntos: 2, tiros_encestados: 1 }, color: "bg-blue-600 text-white" },
  { clave: "3", texto: "+3", cambios: { puntos: 3, tiros_encestados: 1 }, color: "bg-blue-700 text-white" },
  { clave: "fallo", texto: "Falló", cambios: { tiros_fallados: 1 }, color: "bg-slate-600 text-white", campo: "tiros_fallados" },
  { clave: "reb", texto: "REB", cambios: { rebotes: 1 }, color: "bg-emerald-700 text-white", campo: "rebotes" },
  { clave: "ast", texto: "AST", cambios: { asistencias: 1 }, color: "bg-orange-500 text-arena", campo: "asistencias" },
  { clave: "falta", texto: "F", cambios: { faltas: 1 }, color: "bg-amber-500 text-arena", campo: "faltas" },
];
const FALTAS_ELIMINACION = 5;
/** "+2" → "−2", "REB" → "−REB" */
const textoResta = (texto: string) => (texto.startsWith("+") ? texto.replace("+", "−") : `−${texto}`);

const inicial: Omit<Estadistica, "jugador_id"> = {
  puntos: 0,
  rebotes: 0,
  asistencias: 0,
  faltas: 0,
  flagrantes: 0,
  tiros_encestados: 0,
  tiros_fallados: 0,
  estado: "jugó",
};

function normalizar(texto: string | null | undefined) {
  return String(texto ?? "").trim().toLowerCase();
}

function fechaPartido(fecha: string | null, hora: string | null) {
  if (!fecha) return "";
  return `${fecha}${hora ? ` · ${hora}` : ""}`;
}

export default function PlanillaPage() {
  const { liga, equipos: equiposLiga, ruta, nombre: nombreLiga, temporada, temporadas } = useLiga();
  const modoApp = useModoApp();
  const [partidos, setPartidos] = useState<Partido[]>([]);
  const [jugadoresActuales, setJugadores] = useState<Jugador[]>([]);
  // Solo en partidos de una temporada anterior: el equipo de cada jugador
  // entonces. La ref la lee la sincronización.
  const [equiposTemporada, setEquiposTemporada] = useState<EquiposTemporada | null>(null);
  const equiposTemporadaRef = useRef<EquiposTemporada | null>(null);
  const jugadores = useMemo(
    () => plantillaDeTemporada(jugadoresActuales, equiposTemporada),
    [jugadoresActuales, equiposTemporada]
  );
  const [partidoId, setPartidoId] = useState("");
  const [equipoActivo, setEquipoActivo] = useState("");
  const [estadisticas, setEstadisticas] = useState<
    Record<number, Estadistica>
  >({});
  const [historial, setHistorial] = useState<Accion[]>([]);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  // Jugadas que todavía no llegaron a la base (sin internet o en camino).
  const [porSubir, setPorSubir] = useState<Record<number, true>>({});
  const [sinConexion, setSinConexion] = useState(false);
  const [finalizando, setFinalizando] = useState(false);
  const [resultadoFinal, setResultadoFinal] = useState<{ partidoId: number; puntosLocal: number; puntosVisitante: number } | null>(null);
  const [mensaje, setMensaje] = useState("Listo para comenzar.");
  const [corrigiendo, setCorrigiendo] = useState(false);
  const [error, setError] = useState("");
  // Cola de guardado sin conexión: la ÚLTIMA fila de cada jugador que falta
  // subir. Cada fila es el total del jugador (no un "+2"), así que reenviarla
  // nunca duplica nada. Se copia en el almacenamiento de la tablet para no
  // perderla si se cierra o recarga la página.
  const pendientesRef = useRef<Record<number, Estadistica>>({});
  const partidoIdRef = useRef("");
  const sincronizandoRef = useRef<Promise<void> | null>(null);
  const otraVueltaRef = useRef(false);
  // Error del plan (solo lectura, límite…): reintentar solo no lo arregla, así
  // que se detienen los reintentos automáticos hasta que se pulse "Reintentar".
  const [bloqueadoPorPlan, setBloqueadoPorPlan] = useState(false);
  const bloqueadoPorPlanRef = useRef(false);

  const [autorizado, setAutorizado] = useState<boolean | null>(null);
  const [correo, setCorreo] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [iniciandoSesion, setIniciandoSesion] = useState(false);
  const [errorAcceso, setErrorAcceso] = useState("");

  useEffect(() => {
    let activo = true;

    async function verificarAcceso() {
      setAutorizado(null);
      setErrorAcceso("");

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!activo) return;

      if (!session) {
        setAutorizado(false);
        return;
      }

      const {
        data,
        error: rpcError,
      } = await supabase.rpc("puede_planilla_liga", { p_liga: liga.id });

      if (!activo) return;

      if (rpcError) {
        console.error(
          "Error verificando permiso de planilla:",
          rpcError
        );
        setErrorAcceso(
          "No se pudo verificar el permiso de planilla."
        );
        setAutorizado(false);
        return;
      }

      setAutorizado(Boolean(data));
    }

    void verificarAcceso();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!activo) return;

      if (!session) {
        setAutorizado(false);
      }
    });

    return () => {
      activo = false;
      subscription.unsubscribe();
    };
  }, []);

  async function iniciarSesion(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorAcceso("");

    if (!correo.trim() || !contrasena) {
      setErrorAcceso(
        "Completa el correo y la contraseña."
      );
      return;
    }

    setIniciandoSesion(true);

    const {
      error: loginError,
    } = await supabase.auth.signInWithPassword({
      email: correo.trim(),
      password: contrasena,
    });

    if (loginError) {
      setErrorAcceso(
        "Correo o contraseña incorrectos."
      );
      setIniciandoSesion(false);
      return;
    }

    const {
      data,
      error: rpcError,
    } = await supabase.rpc("puede_planilla_liga", { p_liga: liga.id });

    if (rpcError || !data) {
      await supabase.auth.signOut();
      setAutorizado(false);
      setErrorAcceso(
        "Tu usuario no está autorizado para utilizar la planilla."
      );
      setIniciandoSesion(false);
      return;
    }

    setAutorizado(true);
    setContrasena("");
    setIniciandoSesion(false);
  }

  useEffect(() => {
    if (autorizado !== true) return;

    async function cargar() {
      setCargando(true);
      setError("");

      const [
        {
          data: partidosData,
          error: partidosError,
        },
        {
          data: jugadoresData,
          error: jugadoresError,
        },
      ] = await Promise.all([
        traerTodo((desde, hasta) => supabase
          .from("partidos")
          .select(
            "id, equipo_local, equipo_visitante, fecha, hora, cancha, puntos_local, puntos_visitante, estado, temporada_id"
          )
      .eq("liga_id", liga.id)
          .order("fecha", { ascending: false })
          .order("hora", { ascending: false })
          .order("id")
          .range(desde, hasta)),

        traerTodo((desde, hasta) => supabase
          .from("jugadores")
          .select("id, nombre, numero, equipo, activo")
      .eq("liga_id", liga.id)
          .order("equipo", { ascending: true })
          .order("numero", { ascending: true })
          .order("id")
          .range(desde, hasta)),
      ]);

      if (partidosError || jugadoresError) {
        setError(
          partidosError?.message ||
            jugadoresError?.message ||
            "No se pudieron cargar los datos."
        );
      } else {
        setPartidos((partidosData ?? []) as Partido[]);
        setJugadores((jugadoresData ?? []) as Jugador[]);
        // Desde el panel se llega con ?partido=<id>: se abre directo.
        const pedido = new URLSearchParams(window.location.search).get("partido");
        if (pedido && (partidosData ?? []).some((p) => String(p.id) === pedido)) {
          void cargarEstadisticas(pedido, (partidosData ?? []) as Partido[]);
        }
      }

      setCargando(false);
    }

    void cargar();
  }, [autorizado]);

  // Reintentos: al volver la señal y cada 5 s mientras quede algo por subir.
  const cantidadEnCola = Object.keys(porSubir).length;
  useEffect(() => {
    const alVolver = () => {
      setSinConexion(false);
      if (!bloqueadoPorPlanRef.current) void sincronizar();
    };
    const alPerder = () => setSinConexion(true);
    window.addEventListener("online", alVolver);
    window.addEventListener("offline", alPerder);
    const intervalo =
      cantidadEnCola > 0 && !bloqueadoPorPlan ? window.setInterval(() => void sincronizar(), 5000) : undefined;
    // Aviso si se intenta cerrar o recargar con jugadas sin subir.
    const antesDeSalir = (e: BeforeUnloadEvent) => {
      if (Object.keys(pendientesRef.current).length > 0) e.preventDefault();
    };
    window.addEventListener("beforeunload", antesDeSalir);
    return () => {
      window.removeEventListener("online", alVolver);
      window.removeEventListener("offline", alPerder);
      window.removeEventListener("beforeunload", antesDeSalir);
      if (intervalo) window.clearInterval(intervalo);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sincronizar lee todo de refs
  }, [cantidadEnCola, bloqueadoPorPlan]);

  const partido = useMemo(
    () => partidos.find((item) => item.id === Number(partidoId)) ?? null,
    [partidos, partidoId]
  );

  // Empieza en null (distinto de cualquier id y de undefined) para que la
  // primera vez también se sincronice, igual que hacía el efecto al montar.
  const [partidoSincronizado, setPartidoSincronizado] = useState<number | undefined | null>(null);
  if (partido?.id !== partidoSincronizado) {
    setPartidoSincronizado(partido?.id);
    if (partido) {
      const local = partido.equipo_local ?? "";
      const visitante = partido.equipo_visitante ?? "";

      // Si ya hay un equipo seleccionado y sigue siendo válido,
      // lo conservamos aunque se actualicen las estadísticas.
      // Solo seleccionamos automáticamente un equipo
      // cuando todavía no existe una selección válida.
      const sigueValido =
        equipoActivo &&
        (
          normalizar(equipoActivo) === normalizar(local) ||
          normalizar(equipoActivo) === normalizar(visitante)
        );
      if (!sigueValido) setEquipoActivo(local || visitante);
    }
  }

  const jugadoresDelPartido = useMemo(() => {
    if (!partido) return [];

    const local = normalizar(partido.equipo_local);
    const visitante = normalizar(partido.equipo_visitante);

    return jugadores
      // Cada jugador lleva el equipo con el que jugó ESTE partido.
      .map((jugador) => ({ ...jugador, equipo: equipoDelPartido(estadisticas[jugador.id], jugador.equipo) }))
      .filter((jugador) => {
        const equipo = normalizar(jugador.equipo);
        if (equipo !== local && equipo !== visitante) return false;
        // Inactivos fuera, salvo los que ya tienen fila en este partido.
        return jugador.activo !== false || estadisticas[jugador.id] !== undefined;
      })
      .sort((a, b) => {
        const equipoA =
          normalizar(a.equipo) === local ? 0 : 1;

        const equipoB =
          normalizar(b.equipo) === local ? 0 : 1;

        if (equipoA !== equipoB) {
          return equipoA - equipoB;
        }

        return (
          Number(a.numero ?? 999) -
          Number(b.numero ?? 999)
        );
      });
  }, [jugadores, partido, estadisticas]);

  async function cargarEstadisticas(id: string, lista: Partido[] = partidos) {
    const sinSubir = Object.keys(pendientesRef.current).length;
    if (sinSubir > 0 && id !== partidoIdRef.current) {
      window.alert(
        `Hay ${sinSubir} jugador(es) con jugadas sin subir en este partido.\n\nEspera a que vuelva la conexión antes de cambiar de partido.`
      );
      return;
    }
    setPartidoId(id);
    partidoIdRef.current = id;
    pendientesRef.current = {};
    setPorSubir({});
    setHistorial([]);
    setMensaje("");
    setError("");

    equiposTemporadaRef.current = null;
    setEquiposTemporada(null);

    if (!id) {
      setEstadisticas({});
      return;
    }

    const temporadaPartido = lista.find((p) => String(p.id) === id)?.temporada_id;
    if (temporadaPartido && esTemporadaAnterior(temporadas, temporadaPartido)) {
      const { equipos, error: errorTemporada } = await cargarEquiposDeTemporada(liga.id, temporadaPartido);
      if (partidoIdRef.current !== id) return;
      if (errorTemporada) {
        console.error(errorTemporada);
        setPartidoId("");
        partidoIdRef.current = "";
        setEstadisticas({});
        setError("No se pudieron cargar los equipos de esa temporada. Vuelve a elegir el partido.");
        return;
      }
      equiposTemporadaRef.current = equipos;
      setEquiposTemporada(equipos);
    }

    const {
      data,
      error: statsError,
    } = await supabase
      .from("estadisticas_partido")
      .select(
        "jugador_id, puntos, rebotes, asistencias, faltas, flagrantes, tiros_encestados, tiros_fallados, estado, equipo"
      )
      .eq("liga_id", liga.id)
      .eq("partido_id", Number(id));

    if (statsError) {
      setError(statsError.message);
      return;
    }

    const mapa: Record<number, Estadistica> = {};

    (data ?? []).forEach((fila: Pick<EstadisticaPartidoBD, "jugador_id" | "puntos" | "rebotes" | "asistencias" | "faltas" | "flagrantes" | "tiros_encestados" | "tiros_fallados" | "estado" | "equipo">) => {
      const jugadorId = Number(fila.jugador_id);

      mapa[jugadorId] = {
        jugador_id: jugadorId,
        puntos: Number(fila.puntos) || 0,
        rebotes: Number(fila.rebotes) || 0,
        asistencias: Number(fila.asistencias) || 0,
        faltas: Number(fila.faltas) || 0,
        flagrantes: Number(fila.flagrantes) || 0,
        tiros_encestados:
          Number(fila.tiros_encestados) || 0,
        tiros_fallados:
          Number(fila.tiros_fallados) || 0,
        estado:
          fila.estado === "no_jugo" ||
          fila.estado === "lesionado"
            ? fila.estado
            : "jugó",
        equipo: fila.equipo,
      };
    });

    // Jugadas que quedaron guardadas en esta tablet sin subir (p. ej. se
    // cerró la página sin internet): son más nuevas que lo de la base.
    const guardadas = leerPendientes(id);
    // Una cola antigua puede no traer el equipo: se conserva el de la base.
    for (const fila of Object.values(guardadas)) {
      mapa[fila.jugador_id] = { ...fila, equipo: fila.equipo ?? mapa[fila.jugador_id]?.equipo };
    }
    pendientesRef.current = guardadas;
    actualizarPendientes();

    setEstadisticas(mapa);
    if (Object.keys(guardadas).length) {
      setMensaje(`Se recuperaron jugadas sin subir de ${Object.keys(guardadas).length} jugador(es); subiendo…`);
      void sincronizar();
    } else {
      setMensaje("Estadísticas cargadas.");
    }
  }

  // =========================================================
  // SINCRONIZACIÓN PLANILLA → PARTIDO
  // =========================================================
  // La página principal (/app/page.tsx) obtiene los resultados y la
  // clasificación a partir de estadisticas_partido. También mantenemos
  // puntos_local / puntos_visitante de partidos sincronizados para que
  // resultados, calendario y cualquier otra sección que use esos campos
  // permanezcan consistentes.
  async function sincronizarMarcadorPartido(id: number) {
  if (!id) {
    throw new Error("No se recibió el ID del partido.");
  }

  // 1. Obtener el partido directamente desde Supabase.
  //    No dependemos del estado local de React.
  const {
    data: partidoData,
    error: partidoSelectError,
  } = await supabase
    .from("partidos")
    .select(
      "id, equipo_local, equipo_visitante, puntos_local, puntos_visitante, estado"
    )
      .eq("liga_id", liga.id)
    .eq("id", id)
    .single();

  if (partidoSelectError) {
    throw partidoSelectError;
  }

  if (!partidoData) {
    throw new Error("No se encontró el partido.");
  }

  // 2. Obtener TODAS las estadísticas del partido.
  const local = normalizar(partidoData.equipo_local);
  const visitante = normalizar(partidoData.equipo_visitante);

  const {
    data: estadisticasData,
    error: estadisticasError,
  } = await supabase
    .from("estadisticas_partido")
    .select("jugador_id, puntos, estado, equipo")
      .eq("liga_id", liga.id)
    .eq("partido_id", id);

  if (estadisticasError) {
    throw estadisticasError;
  }

  // 3. Obtener el equipo actual de quienes tienen fila, estén donde estén
  //    ahora (un traspasado sigue sumando a su equipo de ese partido).
  const {
    data: jugadoresData,
    error: jugadoresError,
  } = await supabase
    .from("jugadores")
    .select("id, equipo")
      .eq("liga_id", liga.id)
    .in("id", (estadisticasData ?? []).map((fila) => fila.jugador_id));

  if (jugadoresError) {
    throw jugadoresError;
  }

  // 4. Crear un mapa jugador → equipo actual (respaldo).
  const equiposPorJugador = new Map<number, string | null>();

  (jugadoresData ?? []).forEach((jugador: Pick<JugadorBD, "id" | "equipo">) => {
    equiposPorJugador.set(Number(jugador.id), jugador.equipo);
  });

  // 5. Calcular el marcador directamente desde Supabase.
  let puntosLocal = 0;
  let puntosVisitante = 0;

  (estadisticasData ?? []).forEach((fila: Pick<EstadisticaPartidoBD, "jugador_id" | "puntos" | "estado" | "equipo">) => {
    // Jugadores que no jugaron o estaban lesionados no suman.
    if (
      fila.estado === "no_jugo" ||
      fila.estado === "lesionado"
    ) {
      return;
    }

    const jugadorId = Number(fila.jugador_id);
    const equipo = normalizar(equipoDelPartido(fila, equiposPorJugador.get(jugadorId)));

    if (!equipo) {
      return;
    }

    const puntos = Number(fila.puntos) || 0;

    if (equipo === local) {
      puntosLocal += puntos;
    }

    if (equipo === visitante) {
      puntosVisitante += puntos;
    }
  });

  // 6. Guardar el marcador calculado en el partido.
  const {
    data: partidoActualizado,
    error: partidoUpdateError,
  } = await supabase
    .from("partidos")
    .update({
      puntos_local: puntosLocal,
      puntos_visitante: puntosVisitante,
    })
      .eq("liga_id", liga.id)
    .eq("id", id)
    .select(
      "id, equipo_local, equipo_visitante, fecha, hora, cancha, puntos_local, puntos_visitante, estado"
    )
    .single();

  if (partidoUpdateError) {
    throw partidoUpdateError;
  }

  if (!partidoActualizado) {
    throw new Error(
      "No se pudo actualizar el marcador del partido."
    );
  }

  // 7. Actualizar también el estado local de React.
  setPartidos((actual) =>
    actual.map((item) =>
      item.id === id
        ? {
            ...item,
            puntos_local: puntosLocal,
            puntos_visitante: puntosVisitante,
          }
        : item
    )
  );

  return {
    puntosLocal,
    puntosVisitante,
  };
}

  // Marca el partido como finalizado. Esto es lo que permite que
  // /app/page.tsx lo incluya en clasificación, resultados y destacados.
  async function finalizarPartido() {
    if (!partido) return;

    const confirmar = window.confirm(
      "¿Seguro que deseas FINALIZAR este partido?\n\nDespués de finalizarlo, contará como partido oficial para la clasificación y los jugadores destacados."
    );

    if (!confirmar) return;

    // Antes de cerrar, todas las jugadas tienen que estar en la base.
    await sincronizar();
    const sinSubir = Object.keys(pendientesRef.current).length;
    if (sinSubir > 0) {
      window.alert(
        `No se puede finalizar todavía: hay jugadas de ${sinSubir} jugador(es) sin subir.\n\nEstán guardadas en esta tablet. Finaliza cuando vuelva la conexión.`
      );
      return;
    }

    setFinalizando(true);
    setError("");
    setMensaje("⏳ Cerrando partido...");

    try {
      const marcador = await sincronizarMarcadorPartido(partido.id);

      const { error: updateError } = await supabase
        .from("partidos")
        .update({ estado: "Finalizado" })
      .eq("liga_id", liga.id)
        .eq("id", partido.id);

      if (updateError) throw updateError;


      setResultadoFinal({ partidoId: partido.id, ...marcador });
      // La pantalla también pasa a "finalizado": se bloquean los botones y aparece compartir.
      setPartidos((actual) =>
        actual.map((item) => (item.id === partido.id ? { ...item, estado: "Finalizado" } : item))
      );
      setCorrigiendo(false);
      setMensaje(`Partido finalizado y sincronizado con las estadísticas de ${nombreLiga}.`);
    } catch (err: unknown) {
      console.error("Error finalizando partido:", err);
      if (esErrorDePlan(err)) {
        bloquearPorPlan(err);
      } else {
        setError((err as { message?: string } | null)?.message ?? "No se pudo finalizar el partido.");
        setMensaje("No se pudo finalizar el partido.");
      }
    } finally {
      setFinalizando(false);
    }
  }

  const clavePendientes = (id: string) => `quinteto-planilla:${liga.id}:${id}`;

  function leerPendientes(id: string): Record<number, Estadistica> {
    try {
      const crudo = localStorage.getItem(clavePendientes(id));
      return crudo ? (JSON.parse(crudo) as Record<number, Estadistica>) : {};
    } catch {
      return {};
    }
  }

  function actualizarPendientes() {
    const id = partidoIdRef.current;
    const hay = Object.keys(pendientesRef.current).length > 0;
    try {
      if (hay) localStorage.setItem(clavePendientes(id), JSON.stringify(pendientesRef.current));
      else localStorage.removeItem(clavePendientes(id));
    } catch {
      // Sin almacenamiento (modo privado): la cola sigue en memoria.
    }
    setPorSubir(Object.fromEntries(Object.keys(pendientesRef.current).map((k) => [Number(k), true as const])));
  }

  const esErrorDeRed = (e: unknown) => {
    const texto = String((e as { message?: string })?.message ?? e ?? "");
    return (
      (typeof navigator !== "undefined" && !navigator.onLine) ||
      /fetch|network|load failed|timeout|conexi/i.test(texto)
    );
  };

  /** Detiene los reintentos automáticos y avisa; las jugadas siguen en la cola del dispositivo. */
  function bloquearPorPlan(e: unknown) {
    bloqueadoPorPlanRef.current = true;
    setBloqueadoPorPlan(true);
    setError(traducirErrorPlan(e));
    setMensaje("No se pudo guardar por el plan de la liga.");
  }

  function reintentarTrasBloqueo() {
    bloqueadoPorPlanRef.current = false;
    setBloqueadoPorPlan(false);
    setError("");
    void sincronizar();
  }

  /** Sube la cola (una sola subida a la vez; si llegan jugadas nuevas, repite). */
  function sincronizar(): Promise<void> {
    if (sincronizandoRef.current) {
      otraVueltaRef.current = true;
      return sincronizandoRef.current;
    }
    const tarea = (async () => {
      setGuardando(true);
      for (;;) {
        otraVueltaRef.current = false;
        const id = partidoIdRef.current;
        const lote = { ...pendientesRef.current };
        const filas = Object.values(lote);
        if (!id || filas.length === 0) break;

        const { error: saveError } = await supabase.from("estadisticas_partido").upsert(
          filas.map((n) => ({
            partido_id: Number(id),
            jugador_id: n.jugador_id,
            puntos: Math.max(0, n.puntos),
            rebotes: Math.max(0, n.rebotes),
            asistencias: Math.max(0, n.asistencias),
            faltas: Math.max(0, n.faltas),
            flagrantes: Math.max(0, n.flagrantes),
            tiros_encestados: Math.max(0, n.tiros_encestados),
            tiros_fallados: Math.max(0, n.tiros_fallados),
            estado: n.estado,
            // Temporada anterior: el equipo de entonces, no el actual.
            ...(equiposTemporadaRef.current ? { equipo: n.equipo ?? null } : {}),
          })),
          { onConflict: "partido_id,jugador_id" }
        );

        if (saveError) {
          if (esErrorDeRed(saveError)) {
            setSinConexion(true);
          } else if (esErrorDePlan(saveError)) {
            bloquearPorPlan(saveError);
          } else {
            setError(saveError.message);
            setMensaje("No se pudo guardar. Las jugadas siguen en la tablet y se reintentarán.");
          }
          break;
        }

        // Se quita de la cola solo lo que no cambió mientras se subía.
        for (const fila of filas) {
          if (pendientesRef.current[fila.jugador_id] === lote[fila.jugador_id]) {
            delete pendientesRef.current[fila.jugador_id];
          }
        }
        actualizarPendientes();
        setSinConexion(false);
        setError("");
        bloqueadoPorPlanRef.current = false;
        setBloqueadoPorPlan(false);

        try {
          await sincronizarMarcadorPartido(Number(id));
        } catch (syncError: unknown) {
          if (esErrorDeRed(syncError)) setSinConexion(true);
          else if (esErrorDePlan(syncError)) bloquearPorPlan(syncError);
          else console.error("Error sincronizando marcador:", syncError);
        }

        if (!otraVueltaRef.current && Object.keys(pendientesRef.current).length === 0) {
          setMensaje((m) => (m.startsWith("Se recuperaron") ? "✅ Jugadas recuperadas y subidas." : m));
          break;
        }
      }
    })().finally(() => {
      sincronizandoRef.current = null;
      setGuardando(false);
    });
    sincronizandoRef.current = tarea;
    return tarea;
  }

  function guardarFila(jugadorId: number, nueva: Estadistica) {
    if (!partidoIdRef.current) return Promise.resolve();
    // Primero a la tablet (no se pierde aunque se corte la señal), luego a la base.
    pendientesRef.current[jugadorId] = { ...nueva, jugador_id: jugadorId };
    actualizarPendientes();
    // Con el plan bloqueando, la jugada queda en el dispositivo hasta pulsar "Reintentar".
    if (bloqueadoPorPlanRef.current) return Promise.resolve();
    return sincronizar();
  }

  function obtenerEstadistica(
    jugadorId: number
  ): Estadistica {
    const actual =
      estadisticas[jugadorId];

    return {
      jugador_id: jugadorId,
      puntos: actual?.puntos ?? 0,
      rebotes: actual?.rebotes ?? 0,
      asistencias: actual?.asistencias ?? 0,
      faltas: actual?.faltas ?? 0,
      flagrantes: actual?.flagrantes ?? 0,
      tiros_encestados:
        actual?.tiros_encestados ?? 0,
      tiros_fallados:
        actual?.tiros_fallados ?? 0,
      estado: actual?.estado ?? "jugó",
      equipo: actual?.equipo ?? equiposTemporada?.get(jugadorId),
    };
  }

  function aplicarAccion(
    jugadorId: number,
    cambios: Partial<Record<Campo, number>>,
    etiqueta: string,
    registrar = true
  ) {
    if (partido?.estado?.toLowerCase() === "finalizado") {
      setMensaje("El partido ya está finalizado. No se pueden modificar estadísticas.");
      return;
    }

    const anterior = obtenerEstadistica(jugadorId);
    // Si se corrige por debajo de cero, se registra solo lo que de verdad cambió
    // para que "Deshacer" no invente valores.
    const aplicados: Partial<Record<Campo, number>> = {};
    const nueva: Estadistica = { ...anterior };
    for (const [campo, cantidad] of Object.entries(cambios) as [Campo, number][]) {
      const actual = Number(anterior[campo]) || 0;
      const valor = Math.max(0, actual + cantidad);
      if (valor !== actual) aplicados[campo] = valor - actual;
      nueva[campo] = valor;
    }
    if (Object.keys(aplicados).length === 0) {
      setMensaje("Nada que corregir: ese valor ya está en cero.");
      return;
    }
    // Quien anota o hace una jugada, jugó (si estaba marcado "no jugó", sus puntos no contaban).
    if (Object.values(aplicados).some((v) => v > 0)) nueva.estado = "jugó";

    setEstadisticas((actual) => ({ ...actual, [jugadorId]: nueva }));
    if (registrar) {
      setHistorial((actual) => [...actual, { jugadorId, cambios: aplicados, etiqueta }]);
    }
    setMensaje(etiqueta);
    void guardarFila(jugadorId, nueva);
  }

  async function deshacer() {
    const ultima = historial[historial.length - 1];
    if (!ultima) {
      setMensaje("No hay acciones para deshacer.");
      return;
    }
    const anterior = obtenerEstadistica(ultima.jugadorId);
    const nueva: Estadistica = { ...anterior };
    for (const [campo, cantidad] of Object.entries(ultima.cambios) as [Campo, number][]) {
      nueva[campo] = Math.max(0, (Number(anterior[campo]) || 0) - cantidad);
    }
    setEstadisticas((actual) => ({ ...actual, [ultima.jugadorId]: nueva }));
    setHistorial((actual) => actual.slice(0, -1));
    await guardarFila(ultima.jugadorId, nueva);
    setMensaje(`↩️ Deshecho: ${ultima.etiqueta}`);
  }

  const equipos = useMemo(() => {
    if (!partido) return [];

    return [
      partido.equipo_local,
      partido.equipo_visitante,
    ].filter(Boolean) as string[];
  }, [partido]);

  // Marcador calculado directamente desde los PTS registrados por jugador.
  // Esto permite ver el total exacto del equipo en tiempo real, sin depender
  // de los campos puntos_local / puntos_visitante de la tabla partidos.

  // Totales de puntos, rebotes y asistencias por equipo.
  const marcadorEquipos = useMemo(() => {
    const resultado: Record<
      string,
      { puntos: number; rebotes: number; asistencias: number }
    > = {};

    if (!partido) return resultado;

    const local = normalizar(partido.equipo_local);
    const visitante = normalizar(partido.equipo_visitante);

    [local, visitante].forEach((equipo) => {
      if (equipo) {
        resultado[equipo] = { puntos: 0, rebotes: 0, asistencias: 0 };
      }
    });

    jugadoresDelPartido.forEach((jugador) => {
      const equipo = normalizar(jugador.equipo);
      const stats = estadisticas[jugador.id];

      if (!stats) return;
      if (stats.estado === "no_jugo" || stats.estado === "lesionado") {
        return;
      }

      if (!resultado[equipo]) return;

      resultado[equipo].puntos += Number(stats.puntos) || 0;
      resultado[equipo].rebotes += Number(stats.rebotes) || 0;
      resultado[equipo].asistencias += Number(stats.asistencias) || 0;
    });

    return resultado;
  }, [estadisticas, jugadoresDelPartido, partido]);

  function obtenerMarcadorEquipo(nombreEquipo: string) {
    return marcadorEquipos[normalizar(nombreEquipo)]?.puntos ?? 0;
  }

  function obtenerTotalesEquipo(nombreEquipo: string) {
    return (
      marcadorEquipos[normalizar(nombreEquipo)] ?? {
        puntos: 0,
        rebotes: 0,
        asistencias: 0,
      }
    );
  }


  function jugadoresEquipo(
    nombreEquipo: string
  ) {
    return jugadoresDelPartido.filter(
      (jugador) =>
        normalizar(jugador.equipo) ===
        normalizar(nombreEquipo)
    );
  }

  if (autorizado === null) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-arena px-4 text-white">
        <div className="text-center">
          <CircleDot size={40} aria-hidden="true" className="mx-auto text-liga-2" />

          <p className="mt-3 text-lg font-black">
            Verificando acceso...
          </p>
        </div>
      </main>
    );
  }

  if (!autorizado) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-arena px-4 text-white">
        <div className="w-full max-w-md rounded-2xl border border-arena-linea bg-arena-2 p-6 shadow-2xl">
          <div className="text-center">
            <CircleDot size={48} aria-hidden="true" className="mx-auto text-liga-2" />

            <p className="mt-3 text-sm font-black tracking-[0.25em] text-blue-400">
              {nombreLiga}
            </p>

            <h1 className="mt-2 text-2xl font-black">
              PLANILLA EN VIVO
            </h1>

            <p className="mt-2 text-sm text-arena-tenue">
              Acceso exclusivo para anotadores autorizados.
            </p>
          </div>

          {errorAcceso && (
            <div className="mt-5 rounded-lg border border-red-800 bg-red-950 px-4 py-3 text-sm font-bold text-red-300">
              <TriangleAlert size={16} aria-hidden="true" className="mr-1.5 inline align-[-2px]" />
              {errorAcceso}
            </div>
          )}

          <form
            onSubmit={iniciarSesion}
            className="mt-6 space-y-4"
          >
            <div>
              <label className="mb-1.5 block text-sm font-bold text-arena-tenue">
                Correo electrónico
              </label>

              <input
                type="email"
                value={correo}
                onChange={(e) =>
                  setCorreo(e.target.value)
                }
                placeholder="correo@ejemplo.com"
                autoComplete="email"
                disabled={iniciandoSesion}
                className="w-full rounded-lg border border-arena-linea bg-arena-2 px-4 py-3 text-white placeholder:text-arena-tenue focus:border-liga"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-bold text-arena-tenue">
                Contraseña
              </label>

              <input
                type="password"
                value={contrasena}
                onChange={(e) =>
                  setContrasena(e.target.value)
                }
                placeholder="••••••••"
                autoComplete="current-password"
                disabled={iniciandoSesion}
                className="w-full rounded-lg border border-arena-linea bg-arena-2 px-4 py-3 text-white placeholder:text-arena-tenue focus:border-liga"
              />
            </div>

            <button
              type="submit"
              disabled={iniciandoSesion}
              className="w-full rounded-lg bg-blue-600 px-4 py-3 text-sm font-black text-white shadow-lg transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {iniciandoSesion
                ? "VERIFICANDO..."
                : "INGRESAR A PLANILLA"}
            </button>
          </form>
        </div>
      </main>
    );
  }

  if (cargando) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-arena px-4 text-white">
        <div className="text-center">
          <CircleDot size={40} aria-hidden="true" className="mx-auto text-liga-2" />

          <p className="mt-2 text-lg font-black">
            Cargando planilla...
          </p>
        </div>
      </main>
    );
  }

  const equipoMostrado = equipoActivo || equipos[0] || "";
  const finalizado = partido?.estado?.toLowerCase() === "finalizado";
  const cantidadPorSubir = Object.keys(porSubir).length;
  const ultima = historial[historial.length - 1];
  const faltasEquipo = (nombreEquipo: string) =>
    jugadoresEquipo(nombreEquipo).reduce((suma, j) => suma + (estadisticas[j.id]?.faltas ?? 0), 0);
  const pendientes = partidos.filter((p) => p.estado?.toLowerCase() !== "finalizado");
  const terminados = partidos.filter((p) => p.estado?.toLowerCase() === "finalizado");

  function tocar(jugador: Jugador, boton: Boton) {
    const signo = corrigiendo ? -1 : 1;
    const cambios = Object.fromEntries(
      Object.entries(boton.cambios).map(([campo, cantidad]) => [campo, cantidad * signo])
    ) as Partial<Record<Campo, number>>;
    const texto = corrigiendo ? `Corrección ${textoResta(boton.texto)}` : boton.texto;
    aplicarAccion(jugador.id, cambios, `${texto} · ${jugador.nombre}`);
  }

  return (
    <main className="flex h-[100dvh] w-full flex-col overflow-hidden bg-arena text-white">
      {/* ===== Marcador y partido ===== */}
      <header className="shrink-0 border-b border-arena-linea bg-arena-2 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          {/* En la app no hay botón "atrás": salida a la página de la liga. */}
          {modoApp && (
            <a
              href={ruta("/")}
              className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-black text-white hover:bg-white/10"
            >
              ‹ Salir
            </a>
          )}
          <p className="text-xs font-black tracking-[0.18em] text-blue-400">{nombreLiga}</p>
          {partido && !finalizado && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-error px-2 py-0.5 text-xs font-black text-white">
              <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-white motion-reduce:animate-none" />
              EN VIVO
            </span>
          )}
          {finalizado && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-exito px-2 py-0.5 text-xs font-black text-white">
              <Flag size={14} aria-hidden="true" />
              FINALIZADO
            </span>
          )}
          <select
            value={partidoId}
            onChange={(e) => void cargarEstadisticas(e.target.value)}
            aria-label="Partido"
            className="order-last min-w-0 basis-full rounded-lg border border-arena-linea bg-arena-2 px-3 py-2 text-sm font-bold text-white sm:order-none sm:ml-auto sm:max-w-md sm:flex-1 sm:basis-auto"
          >
            <option value="">Selecciona el partido…</option>
            {pendientes.length > 0 && (
              <optgroup label="Por jugar">
                {[...pendientes].reverse().map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.equipo_local} vs {item.equipo_visitante} · {fechaPartido(item.fecha, item.hora)}
                  </option>
                ))}
              </optgroup>
            )}
            {terminados.length > 0 && (
              <optgroup label="Finalizados">
                {terminados.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.equipo_local} {item.puntos_local}-{item.puntos_visitante} {item.equipo_visitante} · {fechaPartido(item.fecha, item.hora)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <span
            className={`ml-auto shrink-0 rounded-lg px-2 py-2 text-xs font-black sm:ml-0 ${
              sinConexion
                ? "bg-alerta text-white"
                : cantidadPorSubir > 0 || guardando
                  ? "bg-orange-950 text-orange-300"
                  : "bg-arena text-emerald-400"
            }`}
          >
            {sinConexion && <WifiOff size={14} aria-hidden="true" className="mr-1 inline align-[-2px]" />}
            {sinConexion
              ? `Sin internet · ${cantidadPorSubir} por subir`
              : cantidadPorSubir > 0 || guardando
                ? "● Guardando…"
                : "● Guardado"}
          </span>
        </div>

        {partido && (
          <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            {[partido.equipo_local ?? "", partido.equipo_visitante ?? ""].map((nombreEquipo, i) => (
              <div key={nombreEquipo} className={`min-w-0 ${i === 0 ? "order-1 text-right" : "order-3 text-left"}`}>
                <p className="truncate text-sm font-black uppercase text-arena-tenue md:text-base">{nombreEquipo}</p>
                <p className="text-xs font-bold text-arena-tenue">
                  Faltas {faltasEquipo(nombreEquipo)} · REB {obtenerTotalesEquipo(nombreEquipo).rebotes} · AST{" "}
                  {obtenerTotalesEquipo(nombreEquipo).asistencias}
                </p>
              </div>
            ))}
            <div className="order-2 flex items-center gap-2 rounded-xl bg-arena px-4 py-1 font-black tabular-nums">
              <span className="font-marcador text-4xl md:text-5xl">{obtenerMarcadorEquipo(partido.equipo_local ?? "")}</span>
              <span className="font-marcador text-xl text-arena-tenue">–</span>
              <span className="font-marcador text-4xl md:text-5xl">{obtenerMarcadorEquipo(partido.equipo_visitante ?? "")}</span>
            </div>
          </div>
        )}

        {sinConexion && (
          <div className="mt-2 rounded-lg border border-amber-600 bg-amber-950 px-3 py-1.5 text-center text-sm font-bold text-amber-200">
            <WifiOff size={16} aria-hidden="true" className="mr-1.5 inline align-[-2px]" />
            Sin internet: sigue anotando. Todo queda guardado en esta tablet y se sube solo cuando vuelva la señal.
          </div>
        )}
        {error && !sinConexion && (
          <div className="mt-2 rounded-lg border border-red-900 bg-red-950 px-3 py-1.5 text-center text-sm font-bold text-red-300">
            <TriangleAlert size={16} aria-hidden="true" className="mr-1.5 inline align-[-2px]" />
            {error}
            {bloqueadoPorPlan && (
              <>
                {" "}Las jugadas quedan guardadas en este dispositivo.
                <button
                  type="button"
                  onClick={reintentarTrasBloqueo}
                  className="ml-2 rounded-md border border-red-300 px-2 py-0.5 text-xs font-black text-red-200"
                >
                  Reintentar
                </button>
              </>
            )}
          </div>
        )}
      </header>

      {!partido ? (
        <section className="m-4 rounded-2xl border border-arena-linea bg-arena-2 p-8 text-center">
          <CircleDot size={48} aria-hidden="true" className="mx-auto text-liga-2" />
          <h2 className="mt-3 text-xl font-black">Selecciona el partido</h2>
          <p className="mt-2 text-sm text-arena-tenue">
            En tablet, acuéstala (horizontal) para ver los dos equipos a la vez.
          </p>
        </section>
      ) : (
        <>
          {/* Pestañas: solo cuando no caben los dos equipos */}
          <div className="grid shrink-0 grid-cols-2 gap-2 border-b border-arena-linea p-2 min-[1000px]:hidden">
            {equipos.map((equipo) => {
              const activo = normalizar(equipo) === normalizar(equipoMostrado);
              return (
                <button
                  key={equipo}
                  type="button"
                  onClick={() => setEquipoActivo(equipo)}
                  className={`flex min-h-12 items-center justify-between gap-2 rounded-xl px-4 text-base font-black ${
                    activo ? "bg-liga text-liga-texto" : "bg-arena-2 text-arena-tenue"
                  }`}
                >
                  <span className="truncate">{equipo}</span>
                  <span className="font-marcador text-xl tabular-nums">{obtenerMarcadorEquipo(equipo)}</span>
                </button>
              );
            })}
          </div>

          <div className="grid min-h-0 flex-1 gap-2 p-2 min-[1000px]:grid-cols-2">
            {equipos.map((equipo) => {
              const visible = normalizar(equipo) === normalizar(equipoMostrado);
              const lista = jugadoresEquipo(equipo);
              return (
                <section
                  key={equipo}
                  className={`min-h-0 flex-col overflow-hidden rounded-2xl border border-arena-linea bg-arena-2 ${
                    visible ? "flex" : "hidden min-[1000px]:flex"
                  }`}
                >
                  <div className="flex shrink-0 items-center justify-between gap-2 border-b border-arena-linea bg-arena-2 px-3 py-2">
                    <h2 className="truncate text-lg font-black">
                      <span className="mr-2 rounded bg-blue-600 px-1.5 py-0.5 text-xs">
                        {normalizar(equipo) === normalizar(partido.equipo_local) ? "LOCAL" : "VISITA"}
                      </span>
                      {equipo}
                    </h2>
                    <span className="shrink-0 font-marcador text-2xl font-black tabular-nums">{obtenerMarcadorEquipo(equipo)}</span>
                  </div>

                  <ul className="min-h-0 flex-1 divide-y divide-arena-linea overflow-y-auto overscroll-contain">
                    {lista.length === 0 && (
                      <li className="p-6 text-center text-sm text-arena-tenue">Este equipo no tiene jugadores registrados.</li>
                    )}
                    {lista.map((jugador) => {
                      const s = obtenerEstadistica(jugador.id);
                      const eliminado = s.faltas >= FALTAS_ELIMINACION;
                      const noJugo = s.estado !== "jugó";
                      return (
                        <li key={jugador.id} className={`px-2 py-2 ${eliminado ? "bg-red-950/60" : ""}`}>
                          <div className="flex items-center gap-2">
                            <span
                              className={`flex h-9 w-10 shrink-0 items-center justify-center rounded-lg text-base font-black ${
                                eliminado ? "bg-red-600" : "bg-arena-linea"
                              }`}
                            >
                              {jugador.numero ?? "–"}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className={`truncate text-base font-black leading-tight ${noJugo ? "text-arena-tenue" : ""}`}>
                                {jugador.nombre}
                              </p>
                              <p className="text-xs font-bold text-arena-tenue">
                                {eliminado ? (
                                  <span className="text-red-400">ELIMINADO · {s.faltas} faltas</span>
                                ) : noJugo ? (
                                  "No jugó"
                                ) : (
                                  <>
                                    TC {s.tiros_encestados}/{s.tiros_encestados + s.tiros_fallados}
                                    {s.faltas > 0 && <span className={s.faltas >= 4 ? " text-amber-400" : ""}> · {s.faltas} F</span>}
                                  </>
                                )}
                              </p>
                            </div>
                            <span className="w-12 shrink-0 text-right text-3xl font-black tabular-nums">{s.puntos}</span>
                            {porSubir[jugador.id] && (
                              <span className="text-xs text-orange-400" title="Jugada sin subir todavía">●</span>
                            )}
                          </div>
                          <div className="mt-1.5 grid grid-cols-7 gap-1.5">
                            {BOTONES.map((boton) => {
                              const valor = boton.campo ? s[boton.campo] : null;
                              return (
                                <button
                                  key={boton.clave}
                                  type="button"
                                  disabled={finalizado}
                                  onClick={() => tocar(jugador, boton)}
                                  className={`flex h-12 flex-col items-center justify-center rounded-lg font-black leading-none shadow-sm transition active:scale-95 disabled:opacity-30 ${
                                    corrigiendo ? "bg-rose-700 text-white ring-1 ring-rose-400" : boton.color
                                  }`}
                                >
                                  <span className="text-sm md:text-base">
                                    {corrigiendo ? textoResta(boton.texto) : boton.texto}
                                  </span>
                                  {valor !== null && <span className="mt-0.5 text-xs">{valor}</span>}
                                </button>
                              );
                            })}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>

          {/* ===== Controles ===== */}
          <footer className="shrink-0 border-t border-arena-linea bg-arena-2 px-3 py-2">
            {finalizado ? (
              <div className="space-y-2">
                <p className="text-center text-sm font-black text-emerald-300">
                  <Flag size={16} aria-hidden="true" className="mr-1.5 inline align-[-2px]" />
                  Partido finalizado · ya cuenta en la clasificación y las estadísticas
                </p>
                <CompartirResultado
                  oscuro
                  titulo={`${partido.equipo_local} vs ${partido.equipo_visitante}`}
                  texto={textoResultado({
                    liga: nombreLiga,
                    local: partido.equipo_local ?? "",
                    visitante: partido.equipo_visitante ?? "",
                    puntosLocal: (resultadoFinal?.partidoId === partido.id ? resultadoFinal.puntosLocal : null) ?? Number(partido.puntos_local ?? 0),
                    puntosVisitante: (resultadoFinal?.partidoId === partido.id ? resultadoFinal.puntosVisitante : null) ?? Number(partido.puntos_visitante ?? 0),
                    fecha: partido.fecha,
                    lideres: lideresPorEquipo(
                      jugadores.map((j) => ({
                        nombre: j.nombre,
                        equipo: equipoDelPartido(estadisticas[j.id], j.equipo),
                        puntos: estadisticas[j.id]?.estado === "jugó" ? estadisticas[j.id]?.puntos ?? 0 : 0,
                      })),
                      [partido.equipo_local ?? "", partido.equipo_visitante ?? ""]
                    ),
                    url: `${typeof window !== "undefined" ? window.location.origin : ""}${ruta(`/resultados/${partido.id}`)}`,
                  })}
                />
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void deshacer()}
                  disabled={!ultima || finalizando}
                  className="flex min-h-12 min-w-0 max-w-full items-center gap-2 rounded-xl bg-arena-linea px-4 text-sm font-black active:scale-95 disabled:opacity-30"
                >
                  <Undo2 size={16} aria-hidden="true" className="shrink-0" />
                  <span className="truncate">{ultima ? `Deshacer: ${ultima.etiqueta}` : "Deshacer"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCorrigiendo((v) => !v)}
                  aria-pressed={corrigiendo}
                  className={`min-h-12 rounded-xl px-4 text-sm font-black active:scale-95 ${
                    corrigiendo ? "bg-rose-600 text-white" : "border border-arena-linea text-white"
                  }`}
                >
                  {corrigiendo ? (
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 size={16} aria-hidden="true" />
                      Terminar corrección
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <Pencil size={16} aria-hidden="true" />
                      Corregir
                    </span>
                  )}
                </button>
                <p className="hidden min-w-0 flex-1 truncate text-center text-xs font-bold text-arena-tenue md:block">
                  {corrigiendo ? "Modo corrección: cada botón RESTA" : mensaje}
                </p>
                <button
                  type="button"
                  onClick={() => void finalizarPartido()}
                  disabled={finalizando}
                  className="ml-auto min-h-12 rounded-xl bg-red-600 px-4 text-sm font-black text-white active:scale-95 disabled:opacity-50"
                >
                  {finalizando ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Loader2 size={16} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
                      Finalizando…
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <Flag size={16} aria-hidden="true" />
                      Finalizar partido
                    </span>
                  )}
                </button>
              </div>
            )}
          </footer>
        </>
      )}
    </main>
  );
}

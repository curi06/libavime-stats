"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { esErrorDePlan, traducirErrorPlan } from "@/lib/planes";
import { traerTodo } from "@/lib/paginar";
import { useLiga } from "@/app/components/LigaContext";
import { Aviso, Boton, Campo, TituloPagina } from "@/app/components/ui";
import CargaMasivaPartidos from "@/app/components/admin/CargaMasivaPartidos";
import { SoloLectura, useRol } from "@/app/components/admin/RolContext";

type EquipoFila = { id: number; nombre: string; activo?: boolean };

type PartidoFila = {
  id: number;
  equipo_local: string;
  equipo_visitante: string;
  fecha: string;
  hora: string;
  cancha: string;
  estado: string | null;
  puntos_local: number | null;
  puntos_visitante: number | null;
};

export default function AdminPartidos() {
  const { liga, equipos: equiposLiga, ruta, nombre: nombreLiga, temporada } = useLiga();
  const { esAdministrador } = useRol();
  const router = useRouter();

  const [equipoLocal, setEquipoLocal] = useState("");
  const [equipoVisitante, setEquipoVisitante] = useState("");
  const [fecha, setFecha] = useState("");
  const [hora, setHora] = useState("");
  const [cancha, setCancha] = useState("");

  const [equipos, setEquipos] = useState<EquipoFila[]>([]);
  const [partidos, setPartidos] = useState<PartidoFila[]>([]);
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [eliminandoId, setEliminandoId] = useState<number | null>(null);
  const [resultado, setResultado] = useState<{
    id: number;
    local: string;
    visitante: string;
  } | null>(null);
  const [guardandoResultado, setGuardandoResultado] = useState(false);
  const [aviso, setAviso] = useState<{
    tipo: "exito" | "error" | "info";
    texto: React.ReactNode;
  } | null>(null);
  const temporizadorAviso = useRef<ReturnType<typeof setTimeout> | null>(null);

  function mostrarAviso(tipo: "exito" | "error" | "info", texto: React.ReactNode) {
    if (temporizadorAviso.current) clearTimeout(temporizadorAviso.current);
    setAviso({ tipo, texto });
    if (tipo === "exito") {
      temporizadorAviso.current = setTimeout(() => setAviso(null), 4000);
    }
  }

  useEffect(() => {
    return () => {
      if (temporizadorAviso.current) clearTimeout(temporizadorAviso.current);
    };
  }, []);

  useEffect(() => {
    verificarSesion();
    cargarEquipos();
    cargarPartidos();
  }, []);

  async function verificarSesion() {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) {
      router.push("/login");
    }
  }

  async function cargarEquipos() {
    const { data, error } = await supabase
      .from("equipos")
      .select("*")
      .eq("liga_id", liga.id)
      .order("nombre");

    if (error) {
      console.error("Error al cargar equipos:", error);
      return;
    }

    if (data) {
      setEquipos(data);
    }
  }

  async function cargarPartidos() {
    const { data, error } = await traerTodo((desde, hasta) => supabase
      .from("partidos")
      .select("*")
      .eq("liga_id", liga.id)
      .order("fecha", { ascending: true })
      .order("id").range(desde, hasta));

    if (error) {
      console.error("Error al cargar partidos:", error);
      return;
    }

    setPartidos(data ?? []);
  }

  function limpiarFormulario() {
    setEquipoLocal("");
    setEquipoVisitante("");
    setFecha("");
    setHora("");
    setCancha("");
    setEditandoId(null);
  }

  async function guardarPartido(e: React.FormEvent) {
    e.preventDefault();

    if (
      !equipoLocal ||
      !equipoVisitante ||
      !fecha ||
      !hora ||
      !cancha
    ) {
      mostrarAviso("error", "Completa todos los campos del partido antes de guardar.");
      return;
    }

    if (equipoLocal === equipoVisitante) {
      mostrarAviso("error", "El equipo local y el visitante no pueden ser el mismo. Elige equipos distintos.");
      return;
    }

    setGuardando(true);
    try {
      if (editandoId) {
        const { error } = await supabase
          .from("partidos")
          .update({
            equipo_local: equipoLocal,
            equipo_visitante: equipoVisitante,
            fecha,
            hora,
            cancha,
          })
          .eq("liga_id", liga.id)
          .eq("id", editandoId);

        if (error) {
          console.error("Error al actualizar partido:", error);
          mostrarAviso("error", esErrorDePlan(error) ? traducirErrorPlan(error) : `No se pudo actualizar el partido: ${error.message}. Revisa los datos e inténtalo de nuevo.`);
          return;
        }

        mostrarAviso("exito", "Se actualizó el partido.");

        limpiarFormulario();
        await cargarPartidos();

        return;
      }

      // Cada partido pertenece a la temporada activa de esta liga
      // (si no hay ninguna marcada como activa, a la más reciente).
      const { data: temporadaActual } = await supabase
        .from("admin_temporadas")
        .select("id")
        .eq("liga_id", liga.id)
        .order("activa", { ascending: false })
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!temporadaActual) {
        mostrarAviso(
          "error",
          <>
            Esta liga todavía no tiene una temporada. Crea o activa una en la sección{" "}
            <Link href={ruta("/admin/temporadas")} className="font-bold underline">
              Temporadas
            </Link>{" "}
            y vuelve a guardar el partido.
          </>
        );
        return;
      }

      const { error } = await supabase
        .from("partidos")
        .insert([
          {
            liga_id: liga.id,
            temporada_id: temporadaActual.id,
            equipo_local: equipoLocal,
            equipo_visitante: equipoVisitante,
            fecha,
            hora,
            cancha,
            estado: "Programado",
          },
        ]);

      if (error) {
        console.error("Error al guardar partido:", error);
        mostrarAviso("error", esErrorDePlan(error) ? traducirErrorPlan(error) : `No se pudo guardar el partido: ${error.message}. Revisa los datos e inténtalo de nuevo.`);
        return;
      }

      mostrarAviso("exito", "Se guardó el partido.");

      limpiarFormulario();
      await cargarPartidos();
    } finally {
      setGuardando(false);
    }
  }

  function editarPartido(partido: PartidoFila) {
    setEditandoId(partido.id);
    setEquipoLocal(partido.equipo_local ?? "");
    setEquipoVisitante(partido.equipo_visitante ?? "");
    setFecha(partido.fecha ?? "");
    setHora(partido.hora ?? "");
    setCancha(partido.cancha ?? "");

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  async function eliminarPartido(partido: PartidoFila) {
    const confirmar = confirm(
      `¿Eliminar el partido ${partido.equipo_local} vs ${partido.equipo_visitante} (${partido.fecha})? Esta acción no se puede deshacer.`
    );

    if (!confirmar) return;

    setEliminandoId(partido.id);
    try {
      const { error } = await supabase
        .from("partidos")
        .delete()
        .eq("liga_id", liga.id)
        .eq("id", partido.id);

      if (error) {
        console.error("Error al eliminar partido:", error);
        mostrarAviso("error", esErrorDePlan(error) ? traducirErrorPlan(error) : `No se pudo eliminar el partido: ${error.message}.`);
        return;
      }

      mostrarAviso("exito", "Se eliminó el partido.");

      limpiarFormulario();
      await cargarPartidos();
    } finally {
      setEliminandoId(null);
    }
  }

  function registrarResultado(partido: PartidoFila) {
    setResultado({
      id: partido.id,
      local: partido.puntos_local?.toString() ?? "",
      visitante: partido.puntos_visitante?.toString() ?? "",
    });
  }

  async function guardarResultado(partido: PartidoFila) {
    if (!resultado || resultado.id !== partido.id) return;

    const puntosLocal = Number(resultado.local);
    const puntosVisitante = Number(resultado.visitante);

    if (
      resultado.local.trim() === "" ||
      resultado.visitante.trim() === "" ||
      !Number.isInteger(puntosLocal) ||
      !Number.isInteger(puntosVisitante) ||
      !Number.isFinite(puntosLocal) ||
      !Number.isFinite(puntosVisitante) ||
      puntosLocal < 0 ||
      puntosVisitante < 0
    ) {
      mostrarAviso("error", "Escribe los puntos de ambos equipos como números enteros de 0 o más.");
      return;
    }

    setGuardandoResultado(true);
    try {
      const { error } = await supabase
        .from("partidos")
        .update({
          puntos_local: puntosLocal,
          puntos_visitante: puntosVisitante,
          estado: "Finalizado",
        })
        .eq("liga_id", liga.id)
        .eq("id", partido.id);

      if (error) {
        console.error("Error al guardar resultado:", error);
        mostrarAviso("error", esErrorDePlan(error) ? traducirErrorPlan(error) : `No se pudo guardar el resultado: ${error.message}. Inténtalo de nuevo.`);
        return;
      }

      setResultado(null);
      mostrarAviso("exito", `Se guardó el resultado de ${partido.equipo_local} vs ${partido.equipo_visitante}.`);

      await cargarPartidos();
    } finally {
      setGuardandoResultado(false);
    }
  }

  return (
    <div className="max-w-5xl">
      <TituloPagina subtitulo={`Programa los partidos de ${nombreLiga} y registra sus resultados.`}>
        Partidos
      </TituloPagina>

      <SoloLectura />

      {aviso && (
        <div className="mb-4">
          <Aviso tipo={aviso.tipo} onCerrar={() => setAviso(null)}>
            {aviso.texto}
          </Aviso>
        </div>
      )}

      <div className="rounded-xl border border-linea bg-superficie p-5 md:p-8">
        {esAdministrador && (<>
        <h2 className="mb-6 text-xl font-bold text-tinta">
          {editandoId ? "Editando partido" : "Nuevo partido"}
        </h2>

        <form
          onSubmit={guardarPartido}
          className="grid gap-4"
        >
          <Campo
            como="select"
            etiqueta="Equipo local"
            required
            value={equipoLocal}
            onChange={(e) => setEquipoLocal(e.target.value)}
          >
            <option value="">Equipo Local</option>

            {/* Solo equipos activos (se conserva el elegido al editar un partido existente). */}
            {equipos.filter((e) => e.activo !== false || e.nombre === equipoLocal).map((equipo) => (
              <option key={equipo.id} value={equipo.nombre}>
                {equipo.nombre}
              </option>
            ))}
          </Campo>

          <Campo
            como="select"
            etiqueta="Equipo visitante"
            required
            value={equipoVisitante}
            onChange={(e) => setEquipoVisitante(e.target.value)}
          >
            <option value="">Equipo Visitante</option>

            {equipos.filter((e) => e.activo !== false || e.nombre === equipoVisitante).map((equipo) => (
              <option key={equipo.id} value={equipo.nombre}>
                {equipo.nombre}
              </option>
            ))}
          </Campo>

          <Campo
            etiqueta="Fecha"
            required
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
          />

          <Campo
            etiqueta="Hora"
            required
            type="text"
            placeholder="Hora (Ej: 1:30 PM)"
            value={hora}
            onChange={(e) => setHora(e.target.value)}
          />

          <Campo
            etiqueta="Cancha"
            required
            type="text"
            placeholder="Cancha"
            value={cancha}
            onChange={(e) => setCancha(e.target.value)}
          />

          <Boton type="submit" tamano="lg" cargando={guardando}>
            {editandoId ? "Actualizar partido" : "Guardar partido"}
          </Boton>

          {editandoId && (
            <Boton variante="secundario" tamano="lg" onClick={limpiarFormulario}>
              Cancelar edición
            </Boton>
          )}
        </form>

        <CargaMasivaPartidos
          existentes={partidos.map((p) => ({ fecha: p.fecha, local: p.equipo_local, visitante: p.equipo_visitante }))}
          onGuardado={() => void cargarPartidos()}
        />

        <hr className="my-8 border-linea" />
        </>)}

        <h2 className="mb-4 text-xl font-bold text-tinta">
          Partidos registrados
        </h2>

        {partidos.length === 0 ? (
          <p className="py-6 text-center text-tenue">
            No hay partidos registrados.
          </p>
        ) : (
          <div className="space-y-3">
            {partidos.map((partido) => {
              const finalizado = partido.estado === "Finalizado";

              return (
                <div
                  key={partido.id}
                  className="rounded-xl border border-linea bg-superficie p-4 text-tinta"
                >
                  <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                    <div>
                      <p className="text-lg font-black md:text-xl">
                        {partido.equipo_local}
                        <span className="mx-2 font-black text-error">VS</span>
                        {partido.equipo_visitante}
                      </p>

                      <p className="mt-2">Fecha: {partido.fecha}</p>
                      <p>Hora: {partido.hora}</p>
                      <p>Cancha: {partido.cancha}</p>

                      {finalizado && (
                        <p className="mt-3 text-xl font-black text-exito">
                          {partido.puntos_local} - {partido.puntos_visitante}
                        </p>
                      )}
                    </div>

                    <span
                      className={
                        finalizado
                          ? "inline-block rounded-full bg-green-100 px-4 py-2 text-sm font-bold text-green-900"
                          : "inline-block rounded-full bg-amber-100 px-4 py-2 text-sm font-bold text-amber-900"
                      }
                    >
                      {partido.estado || "Programado"}
                    </span>
                  </div>

                  {esAdministrador && resultado?.id === partido.id && (
                    <form
                      className="mt-4 rounded-xl border border-linea bg-fondo p-4"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void guardarResultado(partido);
                      }}
                    >
                      <p className="mb-3 font-bold text-tinta">Resultado final</p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Campo
                          etiqueta={`Puntos de ${partido.equipo_local}`}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={1}
                          required
                          autoFocus
                          value={resultado.local}
                          onChange={(e) =>
                            setResultado({ ...resultado, local: (e.target as HTMLInputElement).value })
                          }
                        />
                        <Campo
                          etiqueta={`Puntos de ${partido.equipo_visitante}`}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={1}
                          required
                          value={resultado.visitante}
                          onChange={(e) =>
                            setResultado({ ...resultado, visitante: (e.target as HTMLInputElement).value })
                          }
                        />
                      </div>
                      <p className="mt-2 text-sm text-tenue">
                        Al guardar, el partido queda como Finalizado.
                      </p>
                      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                        <Boton type="submit" cargando={guardandoResultado}>
                          Guardar resultado
                        </Boton>
                        <Boton
                          variante="secundario"
                          disabled={guardandoResultado}
                          onClick={() => setResultado(null)}
                        >
                          Cancelar
                        </Boton>
                      </div>
                    </form>
                  )}

                  {esAdministrador && (
                  <div className="mt-4 flex flex-col gap-2 md:flex-row">
                    <Boton
                      variante="secundario"
                      onClick={() => editarPartido(partido)}
                    >
                      Editar
                    </Boton>

                    {resultado?.id !== partido.id && (
                      <Boton onClick={() => registrarResultado(partido)}>
                        {finalizado ? "Editar resultado" : "Registrar resultado"}
                      </Boton>
                    )}

                    <Boton
                      variante="peligro"
                      disabled={eliminandoId === partido.id}
                      onClick={() => eliminarPartido(partido)}
                    >
                      {eliminandoId === partido.id ? "Eliminando…" : "Eliminar"}
                    </Boton>
                  </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

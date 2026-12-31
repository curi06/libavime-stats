"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { esErrorDeEntrenador, esErrorDePlan, traducirErrorPlan } from "@/lib/planes";
import { traerTodo } from "@/lib/paginar";
import { useLiga } from "@/app/components/LigaContext";
import { Aviso, Boton, Campo, TituloPagina } from "@/app/components/ui";
import CargaMasivaJugadores from "@/app/components/admin/CargaMasivaJugadores";
import { SoloLectura, useRol } from "@/app/components/admin/RolContext";
import { contarPartidosDeJugador, textoPartidos } from "@/lib/historial";
import { ACCEPT_IMAGEN, extensionDeTipo, validarImagen } from "@/lib/imagenes";

type Jugador = {
  id: string;
  nombre: string;
  slug: string;
  numero: number | null;
  posicion: string | null;
  equipo: string | null;
  foto: string | null;
  activo?: boolean;
};

export default function AdminJugadores() {
  const { liga, equipos: equiposLiga, ruta, nombre: nombreLiga, temporada } = useLiga();
  const { esAdministrador, esEntrenador, equipoEntrenador } = useRol();
  const router = useRouter();

  const [nombre, setNombre] = useState("");
  const [slug, setSlug] = useState("");
  const [numero, setNumero] = useState("");
  const [posicion, setPosicion] = useState("");
  const [equipo, setEquipo] = useState("");
  const [foto, setFoto] = useState("");
  const [activo, setActivo] = useState(true);
  const [filtroActivo, setFiltroActivo] = useState<"activos" | "inactivos" | "todos">("activos");
  const [cambiandoId, setCambiandoId] = useState<string | null>(null);

  const [subiendo, setSubiendo] = useState(false);
  const [jugadores, setJugadores] = useState<Jugador[]>([]);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{
    tipo: "exito" | "error" | "info";
    texto: string;
  } | null>(null);
  const temporizadorAviso = useRef<ReturnType<typeof setTimeout> | null>(null);

  function mostrarAviso(tipo: "exito" | "error" | "info", texto: string) {
    if (temporizadorAviso.current) clearTimeout(temporizadorAviso.current);
    setAviso({ tipo, texto });
    if (tipo === "exito") {
      temporizadorAviso.current = setTimeout(() => setAviso(null), 4000);
    }
  }

  // Bloqueo por historial: se sube al inicio para que el aviso se vea desde la lista.
  function mostrarBloqueo(texto: string) {
    mostrarAviso("error", texto);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  useEffect(() => {
    return () => {
      if (temporizadorAviso.current) clearTimeout(temporizadorAviso.current);
    };
  }, []);

  useEffect(() => {
    iniciar();
  }, []);

  async function iniciar() {
    await verificarSesion();
    await cargarJugadores();
  }

  async function verificarSesion() {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) {
      router.push("/login");
    }
  }

  // silencioso: actualiza la lista sin la pantalla de "Cargando…" (que
  // desmontaría la carga rápida y su mensaje).
  async function cargarJugadores(silencioso = false) {
    if (!silencioso) setCargando(true);

    const { data, error } = await traerTodo((desde, hasta) => supabase
      .from("jugadores")
      .select(`
        id,
        nombre,
        slug,
        numero,
        posicion,
        equipo,
        foto,
        activo
      `)
      .eq("liga_id", liga.id)
      .order("nombre", { ascending: true })
      .order("id").range(desde, hasta));

    if (error) {
      console.error("Error al cargar jugadores:", error);
      mostrarAviso("error", `No se pudo cargar la lista de jugadores: ${error.message}. Recarga la página para intentarlo de nuevo.`);
      setCargando(false);
      return;
    }

    setJugadores(data ?? []);
    setCargando(false);
  }

  function limpiarFormulario() {
    setNombre("");
    setSlug("");
    setNumero("");
    setPosicion("");
    setEquipo("");
    setFoto("");
    setActivo(true);
    setEditandoId(null);
  }

  async function subirFoto(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const archivo = e.target.files?.[0];

    if (!archivo) return;

    const errorImagen = validarImagen(archivo);
    if (errorImagen) {
      mostrarAviso("error", errorImagen);
      e.target.value = "";
      return;
    }

    setSubiendo(true);

    const extension = extensionDeTipo(archivo.type);

    // Carpeta por liga (ver políticas de Storage). El entrenador solo puede subir a la carpeta de su equipo.
    if (esEntrenador && !equipoEntrenador) {
      mostrarAviso("error", "No se pudo identificar tu equipo.");
      setSubiendo(false);
      e.target.value = "";
      return;
    }
    const carpeta = esEntrenador && equipoEntrenador ? `${liga.id}/equipos/${equipoEntrenador.id}` : liga.id;
    const nombreArchivo =
      `${carpeta}/${Date.now()}-${crypto.randomUUID()}.${extension}`;

    const { error: uploadError } = await supabase.storage
      .from("Jugadores")
      .upload(nombreArchivo, archivo);

    if (uploadError) {
      console.error("Error al subir imagen:", uploadError);
      mostrarAviso("error", `No se pudo subir la foto: ${uploadError.message}. Prueba con otra imagen. Si el problema continúa, revisa el almacenamiento de tu plan en Mi plan.`);
      setSubiendo(false);
      return;
    }

    const { data } = supabase.storage
      .from("Jugadores")
      .getPublicUrl(nombreArchivo);

    setFoto(data.publicUrl);
    setSubiendo(false);
  }

  function editarJugador(jugador: Jugador) {
    setEditandoId(jugador.id);

    setNombre(jugador.nombre ?? "");
    setSlug(jugador.slug ?? "");
    setNumero(
      jugador.numero !== null &&
      jugador.numero !== undefined
        ? String(jugador.numero)
        : ""
    );
    setPosicion(jugador.posicion ?? "");
    setEquipo(jugador.equipo ?? "");
    setFoto(jugador.foto ?? "");
    setActivo(jugador.activo !== false);

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  async function guardarJugador(
    e: React.FormEvent
  ) {
    e.preventDefault();

    // Entrenador: solo foto, número y posición de los jugadores de su equipo.
    if (esEntrenador) {
      if (!editandoId) return;
      setGuardando(true);
      try {
        const { error } = await supabase
          .from("jugadores")
          .update({ numero: numero ? Number(numero) : null, posicion, foto })
          .eq("liga_id", liga.id)
          .eq("id", editandoId);
        if (error) {
          console.error("Error al actualizar:", error);
          mostrarAviso("error", esErrorDePlan(error) || esErrorDeEntrenador(error) ? traducirErrorPlan(error) : `No se pudo actualizar el jugador: ${error.message}. Revisa los datos e inténtalo de nuevo.`);
          return;
        }
        mostrarAviso("exito", `Se actualizó a ${nombre}.`);
        limpiarFormulario();
        await cargarJugadores(true);
      } finally {
        setGuardando(false);
      }
      return;
    }

    if (!nombre || !slug || !equipo) {
      mostrarAviso("error", "Completa al menos el nombre, el slug y el equipo antes de guardar.");
      return;
    }

    setGuardando(true);
    try {

      const datosJugador = {
        liga_id: liga.id,
        nombre,
        slug,
        numero: numero ? Number(numero) : null,
        posicion,
        equipo,
        foto,
        activo,
      };

      if (editandoId) {
        const { error } = await supabase
          .from("jugadores")
          .update(datosJugador)
          .eq("liga_id", liga.id)
          .eq("id", editandoId);

        if (error) {
          console.error("Error al actualizar:", error);
          mostrarAviso("error", esErrorDePlan(error) ? traducirErrorPlan(error) : `No se pudo actualizar el jugador: ${error.message}. Revisa los datos e inténtalo de nuevo.`);
          return;
        }

        mostrarAviso("exito", `Se actualizó a ${nombre}.`);

        limpiarFormulario();
        await cargarJugadores();

        return;
      }

      const { error } = await supabase
        .from("jugadores")
        .insert([datosJugador]);

      if (error) {
        console.error("Error al guardar:", error);
        mostrarAviso("error", esErrorDePlan(error) ? traducirErrorPlan(error) : `No se pudo guardar el jugador: ${error.message}. Revisa los datos e inténtalo de nuevo.`);
        return;
      }

      mostrarAviso("exito", `Se guardó a ${nombre}.`);

      limpiarFormulario();
      await cargarJugadores();
    } finally {
      setGuardando(false);
    }
  }

  async function cambiarActivo(jugador: Jugador) {
    const nuevo = jugador.activo === false;
    setCambiandoId(jugador.id);
    try {
      const { error } = await supabase
        .from("jugadores")
        .update({ activo: nuevo })
        .eq("liga_id", liga.id)
        .eq("id", jugador.id);

      if (error) {
        mostrarAviso("error", esErrorDePlan(error) ? traducirErrorPlan(error) : `No se pudo ${nuevo ? "activar" : "desactivar"} a ${jugador.nombre}: ${error.message}.`);
        return;
      }

      mostrarAviso("exito", `${jugador.nombre} quedó ${nuevo ? "activo" : "inactivo"}.`);
      await cargarJugadores(true);
    } finally {
      setCambiandoId(null);
    }
  }

  async function eliminarJugador(jugador: Jugador) {
    setEliminandoId(jugador.id);
    try {
      try {
        const partidos = await contarPartidosDeJugador(liga.id, jugador.id);
        if (partidos > 0) {
          mostrarBloqueo(`No se puede eliminar a ${jugador.nombre}: tiene estadísticas en ${textoPartidos(partidos)} y se borrarían.${jugador.activo === false ? " Ya está inactivo: no ocupa cupo del plan." : " Usa «Desactivar» para conservarlas sin que ocupe cupo del plan."}`);
          return;
        }
      } catch (e) {
        console.error("Error al revisar el historial del jugador:", e);
        mostrarBloqueo(`No se pudo comprobar si ${jugador.nombre} tiene estadísticas, así que no se eliminó. Revisa tu conexión e inténtalo de nuevo.`);
        return;
      }

      const confirmar = confirm(
        `¿Eliminar a ${jugador.nombre}? Esta acción no se puede deshacer.`
      );

      if (!confirmar) return;

      const { error } = await supabase
        .from("jugadores")
        .delete()
        .eq("liga_id", liga.id)
        .eq("id", jugador.id);

      if (error) {
        console.error("Error al eliminar jugador:", error);
        mostrarAviso("error", esErrorDePlan(error) ? traducirErrorPlan(error) : `No se pudo eliminar a ${jugador.nombre}: ${error.message}.`);
        return;
      }

      mostrarAviso("exito", `Se eliminó a ${jugador.nombre}.`);

      limpiarFormulario();
      await cargarJugadores();
    } finally {
      setEliminandoId(null);
    }
  }

  const jugadoresVisibles = jugadores.filter((j) =>
    esEntrenador
      ? j.equipo === equipoEntrenador?.nombre
      : filtroActivo === "todos"
      ? true
      : filtroActivo === "activos"
      ? j.activo !== false
      : j.activo === false
  );

  if (cargando) {
    return (
      <div>
        {aviso && (
          <div className="mb-4">
            <Aviso tipo={aviso.tipo} onCerrar={() => setAviso(null)}>
              {aviso.texto}
            </Aviso>
          </div>
        )}
        <p className="font-bold text-tinta">Cargando jugadores…</p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl">
      <TituloPagina subtitulo={`Registra y edita los jugadores de ${nombreLiga}.`}>
        Jugadores
      </TituloPagina>

      <SoloLectura />

      {aviso && (
        <div className="mb-4">
          <Aviso tipo={aviso.tipo} onCerrar={() => setAviso(null)}>
            {aviso.texto}
          </Aviso>
        </div>
      )}

      {esEntrenador && !equipoEntrenador && (
        <div className="mb-4">
          <Aviso tipo="info">No se pudo identificar tu equipo. Es posible que el plan de la liga ya no incluya entrenadores.</Aviso>
        </div>
      )}

      <div className="rounded-xl border border-linea bg-superficie p-5 md:p-8">
        {esEntrenador && editandoId && (
          <>
            <h2 className="mb-6 text-xl font-bold text-tinta">Editando a {nombre}</h2>
            <form onSubmit={guardarJugador} className="grid grid-cols-[minmax(0,1fr)] gap-4">
              <p className="text-sm text-tenue">Equipo: {equipo}</p>
              <Campo
                etiqueta="Número"
                type="number"
                placeholder="Número"
                value={numero}
                onChange={(e) => setNumero(e.target.value)}
              />
              <Campo
                etiqueta="Posición"
                type="text"
                placeholder="Posición"
                value={posicion}
                onChange={(e) => setPosicion(e.target.value)}
              />
              <div className="rounded-lg border border-linea-fuerte p-4">
                <label htmlFor="foto-jugador" className="mb-2 block text-sm font-bold text-tinta">
                  Foto del jugador
                </label>
                <input
                  id="foto-jugador"
                  type="file"
                  accept={ACCEPT_IMAGEN}
                  onChange={subirFoto}
                  className="w-full min-w-0 text-sm text-tenue file:mr-3 file:rounded-lg file:border-0 file:bg-liga file:px-3 file:py-2 file:font-bold file:text-liga-texto"
                />
                {subiendo && <p className="mt-2 text-sm text-tenue">Subiendo imagen…</p>}
                {foto && (
                  <img
                    src={foto}
                    alt="Vista previa"
                    className="mt-4 h-32 w-32 rounded-xl border border-linea object-cover"
                  />
                )}
              </div>
              <Boton type="submit" tamano="lg" disabled={subiendo} cargando={guardando} className="w-full">
                {subiendo ? "Subiendo imagen…" : "Guardar cambios"}
              </Boton>
              <Boton variante="secundario" onClick={limpiarFormulario} className="w-full">
                Cancelar edición
              </Boton>
            </form>
            <hr className="my-8 border-linea" />
          </>
        )}

        {esAdministrador && (<>
        <h2 className="mb-6 text-xl font-bold text-tinta">
          {editandoId ? "Editando jugador" : "Nuevo jugador"}
        </h2>

        <form
          onSubmit={guardarJugador}
          className="grid grid-cols-[minmax(0,1fr)] gap-4"
        >
          <Campo
            etiqueta="Nombre completo"
            required
            type="text"
            placeholder="Nombre completo"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />

          <Campo
            etiqueta="Slug"
            ayuda="Identificador para la dirección web, sin espacios."
            required
            type="text"
            placeholder="Slug (ejemplo: juan-perez)"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
          />

          <Campo
            etiqueta="Número"
            type="number"
            placeholder="Número"
            value={numero}
            onChange={(e) => setNumero(e.target.value)}
          />

          <Campo
            etiqueta="Posición"
            type="text"
            placeholder="Posición"
            value={posicion}
            onChange={(e) => setPosicion(e.target.value)}
          />

          {/* Lista de equipos de la liga: evita nombres mal escritos que
              dejarían al jugador fuera de su equipo y de las estadísticas. */}
          <Campo
            como="select"
            etiqueta="Equipo"
            required
            value={equipo}
            onChange={(e) => setEquipo(e.target.value)}
          >
            <option value="">Selecciona el equipo</option>
            {equiposLiga.map((e) => (
              <option key={e.id} value={e.nombre}>{e.nombre}</option>
            ))}
            {equipo && !equiposLiga.some((e) => e.nombre === equipo) && (
              <option value={equipo}>{equipo} (no está en la lista de equipos)</option>
            )}
          </Campo>

          <label className="flex items-center gap-3 text-sm font-bold text-tinta">
            <input
              type="checkbox"
              checked={activo}
              onChange={(e) => setActivo(e.target.checked)}
              className="h-5 w-5"
            />
            Activo
          </label>

          <div className="rounded-lg border border-linea-fuerte p-4">
            <label htmlFor="foto-jugador" className="mb-2 block text-sm font-bold text-tinta">
              Foto del jugador
            </label>

            <input
              id="foto-jugador"
              type="file"
              accept={ACCEPT_IMAGEN}
              onChange={subirFoto}
              className="w-full min-w-0 text-sm text-tenue file:mr-3 file:rounded-lg file:border-0 file:bg-liga file:px-3 file:py-2 file:font-bold file:text-liga-texto"
            />

            {subiendo && (
              <p className="mt-2 text-sm text-tenue">
                Subiendo imagen…
              </p>
            )}

            {foto && (
              <img
                src={foto}
                alt="Vista previa"
                className="mt-4 h-32 w-32 rounded-xl border border-linea object-cover"
              />
            )}
          </div>

          <Boton
            type="submit"
            tamano="lg"
            disabled={subiendo}
            cargando={guardando}
            className="w-full"
          >
            {subiendo
              ? "Subiendo imagen…"
              : editandoId
              ? "Actualizar jugador"
              : "Guardar jugador"}
          </Boton>

          {editandoId && (
            <Boton
              variante="secundario"
              onClick={limpiarFormulario}
              className="w-full"
            >
              Cancelar edición
            </Boton>
          )}
        </form>

        <CargaMasivaJugadores
          existentes={jugadores.map((j) => ({ nombre: j.nombre, slug: j.slug }))}
          onGuardado={() => void cargarJugadores(true)}
        />

        <hr className="my-8 border-linea" />
        </>)}

        <h2 className="mb-2 text-xl font-bold text-tinta">
          Jugadores registrados ({jugadoresVisibles.length})
        </h2>

        {!esEntrenador && (
        <p className="mb-3 text-sm text-tenue">
          Los jugadores inactivos conservan sus estadísticas y no ocupan cupo del plan.
        </p>
        )}

        {!esEntrenador && (
        <div className="mb-4 w-full sm:w-56">
          <Campo
            como="select"
            etiqueta="Mostrar"
            value={filtroActivo}
            onChange={(e) => setFiltroActivo(e.target.value as "activos" | "inactivos" | "todos")}
          >
            <option value="activos">Activos</option>
            <option value="inactivos">Inactivos</option>
            <option value="todos">Todos</option>
          </Campo>
        </div>
        )}

        {jugadoresVisibles.length === 0 ? (
          <p className="py-8 text-center text-tenue">
            No hay jugadores registrados.
          </p>
        ) : (
          <div className="space-y-3">
            {jugadoresVisibles.map((jugador) => (
              <div
                key={jugador.id}
                className="rounded-xl border border-linea bg-superficie p-4"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  {jugador.foto && (
                    <img
                      src={jugador.foto}
                      alt={jugador.nombre}
                      className="h-20 w-20 rounded-full border border-linea object-cover"
                    />
                  )}

                  <div className="flex-1 text-tinta">
                    <p className="text-lg font-black">
                      {jugador.nombre}
                      {jugador.activo === false && (
                        <span className="ml-2 rounded-full border border-linea px-2 py-0.5 align-middle text-xs font-bold text-tenue">
                          Inactivo
                        </span>
                      )}
                    </p>
                    <p>Equipo: {jugador.equipo}</p>
                    <p>Posición: {jugador.posicion || "No registrada"}</p>
                    <p>Número: {jugador.numero ?? "No registrado"}</p>
                  </div>
                </div>

                {esAdministrador && (
                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <Boton
                    variante="secundario"
                    onClick={() => editarJugador(jugador)}
                  >
                    Editar
                  </Boton>

                  <Boton
                    variante="secundario"
                    disabled={cambiandoId === jugador.id}
                    onClick={() => cambiarActivo(jugador)}
                  >
                    {jugador.activo === false ? "Activar" : "Desactivar"}
                  </Boton>

                  <Boton
                    variante="peligro"
                    disabled={eliminandoId === jugador.id}
                    onClick={() => eliminarJugador(jugador)}
                  >
                    {eliminandoId === jugador.id ? "Eliminando…" : "Eliminar"}
                  </Boton>
                </div>
                )}

                {esEntrenador && (
                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <Boton variante="secundario" onClick={() => editarJugador(jugador)}>
                    Editar
                  </Boton>
                </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { esErrorDePlan, traducirErrorPlan } from "@/lib/planes";
import { useLiga } from "@/app/components/LigaContext";
import { colorDeEquipo } from "@/lib/liga";
import { Aviso, Boton, Campo, TituloPagina } from "@/app/components/ui";
import { SoloLectura, useRol } from "@/app/components/admin/RolContext";
import { contarPartidosDeEquipo, idsJugadoresDeEquipo, textoPartidos } from "@/lib/historial";
import { ACCEPT_IMAGEN, extensionDeTipo, validarImagen } from "@/lib/imagenes";

type EquipoFila = {
  id: number;
  nombre: string;
  slug: string | null;
  logo: string | null;
  color?: string | null;
  color_principal?: string | null;
  color_secundario?: string | null;
  activo?: boolean;
};

export default function AdminEquipos() {
  const { liga, equipos: equiposLiga, ruta, nombre: nombreLiga, temporada } = useLiga();
  const router = useRouter();
  const { esAdministrador } = useRol();
  const [nombre, setNombre] = useState("");
  const [slug, setSlug] = useState("");
  const [logo, setLogo] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const [colorPrincipal, setColorPrincipal] = useState("");
  const [colorSecundario, setColorSecundario] = useState("");
  const [activo, setActivo] = useState(true);
  const [filtroActivo, setFiltroActivo] = useState<"activos" | "inactivos" | "todos">("activos");
  const [cambiandoId, setCambiandoId] = useState<number | null>(null);

  const [equipos, setEquipos] = useState<EquipoFila[]>([]);
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [eliminandoId, setEliminandoId] = useState<number | null>(null);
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

    if (!error && data) {
      setEquipos(data);
    }
  }
  async function iniciar() {
    await verificarSesion();
    await cargarEquipos();
  }

  useEffect(() => {
    // Carga inicial de datos desde Supabase (no es un estado derivado).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    iniciar();
  }, []);

async function subirLogo(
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

  // Carpeta por liga: las políticas de Storage solo permiten subir
  // a la carpeta de la liga que uno administra.
  const nombreArchivo =
    `${liga.id}/${Date.now()}.${extensionDeTipo(archivo.type)}`;

  const { error } = await supabase.storage
    .from("Equipos")
    .upload(nombreArchivo, archivo);

  if (error) {
    mostrarAviso("error", `No se pudo subir el logo: ${error.message}. Prueba con otra imagen. Si el problema continúa, revisa el almacenamiento de tu plan en Mi plan.`);
    setSubiendo(false);
    return;
  }

  const { data } = supabase.storage
    .from("Equipos")
    .getPublicUrl(nombreArchivo);

  setLogo(data.publicUrl);

  setSubiendo(false);
}

  async function guardarEquipo(e: React.FormEvent) {
    e.preventDefault();

    setGuardando(true);
    try {
      if (editandoId) {
        // Partidos y jugadores guardan el NOMBRE del equipo: cambiarlo los desconecta.
        const nombreAnterior = equipos.find((e) => e.id === editandoId)?.nombre ?? "";
        const cambiaNombre = nombre !== nombreAnterior;
        let jugadoresDelEquipo: number[] = [];
        if (cambiaNombre) {
          try {
            const partidos = await contarPartidosDeEquipo(liga.id, nombreAnterior);
            if (partidos > 0) {
              mostrarBloqueo(`No se puede cambiar el nombre de ${nombreAnterior}: ya tiene ${textoPartidos(partidos)} y perdería su historial. No se guardó ningún cambio. Vuelve a escribir el nombre ${nombreAnterior} para guardar los demás datos.`);
              return;
            }
            jugadoresDelEquipo = await idsJugadoresDeEquipo(liga.id, nombreAnterior);
          } catch (e) {
            console.error("Error al revisar el historial del equipo:", e);
            mostrarBloqueo("No se pudo comprobar si el equipo tiene historial, así que no se guardó ningún cambio. Revisa tu conexión e inténtalo de nuevo.");
            return;
          }
        }

        const { error } = await supabase
          .from("equipos")
          .update({
            nombre,
            slug,
            logo,
            // "color" es el que usan las páginas; color_principal queda igual por compatibilidad.
            color: colorPrincipal || colorDeEquipo({ nombre }),
            color_principal: colorPrincipal || colorDeEquipo({ nombre }),
            color_secundario: colorSecundario,
            activo,
          })
          .eq("liga_id", liga.id)
          .eq("id", editandoId);

        if (error) {
          mostrarAviso("error", esErrorDePlan(error) ? traducirErrorPlan(error) : `No se pudo actualizar el equipo: ${error.message}. Revisa los datos e inténtalo de nuevo.`);
          return;
        }

        // Sin partidos todavía: sus jugadores pasan al nombre nuevo.
        let errorJugadores = false;
        if (jugadoresDelEquipo.length > 0) {
          const { error: fallo } = await supabase
            .from("jugadores")
            .update({ equipo: nombre })
            .eq("liga_id", liga.id)
            .in("id", jugadoresDelEquipo);
          if (fallo) console.error("Error al mover los jugadores al nombre nuevo:", fallo);
          errorJugadores = Boolean(fallo);
        }

        if (errorJugadores) {
          mostrarBloqueo(`El equipo ya se llama ${nombre}, pero sus jugadores siguen con el nombre ${nombreAnterior}. Edítalos en Jugadores y elige el equipo ${nombre}.`);
        } else {
          mostrarAviso("exito", `Se actualizó el equipo ${nombre}.`);
        }

        setEditandoId(null);
        limpiarFormulario();
        cargarEquipos();
        router.refresh(); // actualiza la lista de equipos de la liga

        return;
      }

      const { error } = await supabase
        .from("equipos")
        .insert([
          {
            liga_id: liga.id,
            nombre,
            slug,
            logo,
            // "color" es el que usan las páginas; color_principal queda igual por compatibilidad.
            color: colorPrincipal || colorDeEquipo({ nombre }),
            color_principal: colorPrincipal || colorDeEquipo({ nombre }),
            color_secundario: colorSecundario,
            activo,
          },
        ]);

      if (error) {
        mostrarAviso("error", esErrorDePlan(error) ? traducirErrorPlan(error) : `No se pudo guardar el equipo: ${error.message}. Revisa los datos e inténtalo de nuevo.`);
        return;
      }

      mostrarAviso("exito", `Se guardó el equipo ${nombre}.`);

      limpiarFormulario();
      cargarEquipos();
      router.refresh(); // actualiza la lista de equipos de la liga
    } finally {
      setGuardando(false);
    }
  }

  function limpiarFormulario() {
    setNombre("");
    setSlug("");
    setLogo("");
    setColorPrincipal("");
    setColorSecundario("");
    setActivo(true);
  }
async function cambiarActivo(equipo: EquipoFila) {
  const nuevo = equipo.activo === false;
  setCambiandoId(equipo.id);
  try {
    const { error } = await supabase
      .from("equipos")
      .update({ activo: nuevo })
      .eq("liga_id", liga.id)
      .eq("id", equipo.id);

    if (error) {
      mostrarAviso("error", esErrorDePlan(error) ? traducirErrorPlan(error) : `No se pudo ${nuevo ? "activar" : "desactivar"} el equipo ${equipo.nombre}: ${error.message}.`);
      return;
    }

    mostrarAviso("exito", `El equipo ${equipo.nombre} quedó ${nuevo ? "activo" : "inactivo"}.`);
    cargarEquipos();
    router.refresh(); // actualiza la lista de equipos de la liga
  } finally {
    setCambiandoId(null);
  }
}

async function eliminarEquipo(equipo: EquipoFila) {
  setEliminandoId(equipo.id);
  try {
    try {
      const partidos = await contarPartidosDeEquipo(liga.id, equipo.nombre);
      if (partidos > 0) {
        mostrarBloqueo(`No se puede eliminar ${equipo.nombre}: tiene ${textoPartidos(partidos)} en su historial.${equipo.activo === false ? " Ya está inactivo: no ocupa cupo del plan." : " Usa «Desactivar» para conservarlo sin que ocupe cupo del plan."}`);
        return;
      }
    } catch (e) {
      console.error("Error al revisar el historial del equipo:", e);
      mostrarBloqueo(`No se pudo comprobar si ${equipo.nombre} tiene historial, así que no se eliminó. Revisa tu conexión e inténtalo de nuevo.`);
      return;
    }

    const confirmar = confirm(
      `¿Eliminar el equipo ${equipo.nombre}? Esta acción no se puede deshacer.`
    );

    if (!confirmar) return;

    const { error } = await supabase
      .from("equipos")
      .delete()
      .eq("liga_id", liga.id)
      .eq("id", equipo.id);

    if (error) {
      mostrarAviso("error", esErrorDePlan(error) ? traducirErrorPlan(error) : `No se pudo eliminar el equipo ${equipo.nombre}: ${error.message}.`);
      return;
    }

    setEditandoId(null);

    mostrarAviso("exito", `Se eliminó el equipo ${equipo.nombre}.`);

    limpiarFormulario();

    cargarEquipos();
    router.refresh(); // actualiza la lista de equipos de la liga
  } finally {
    setEliminandoId(null);
  }
}

  function editarEquipo(equipo: EquipoFila) {
    setEditandoId(equipo.id);

    setNombre(equipo.nombre || "");
    setSlug(equipo.slug || "");
    setLogo(equipo.logo || "");
    // Si antes se escribió un nombre ("Verde"), se traduce al color.
    setColorPrincipal(colorDeEquipo(equipo));
    setColorSecundario(
      /^#[0-9a-f]{6}$/i.test(equipo.color_secundario ?? "") ? (equipo.color_secundario as string) : "#ffffff"
    );
    setActivo(equipo.activo !== false);
  }

  const equiposVisibles = equipos.filter((e) =>
    filtroActivo === "todos"
      ? true
      : filtroActivo === "activos"
      ? e.activo !== false
      : e.activo === false
  );

  return (
    <div className="max-w-4xl">
      <TituloPagina subtitulo={`Registra y edita los equipos de ${nombreLiga}.`}>
        Equipos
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
          {editandoId ? "Editando equipo" : "Nuevo equipo"}
        </h2>

        <form
          onSubmit={guardarEquipo}
          className="grid grid-cols-[minmax(0,1fr)] gap-4"
        >
          <Campo
            etiqueta="Nombre"
            type="text"
            placeholder="Nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />

          <Campo
            etiqueta="Slug"
            ayuda="Identificador para la dirección web, sin espacios."
            type="text"
            placeholder="Slug"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="logo-equipo" className="text-sm font-bold text-tinta">
              Logo del equipo
            </label>
            <input
              id="logo-equipo"
              type="file"
              accept={ACCEPT_IMAGEN}
              onChange={subirLogo}
              className="w-full min-w-0 rounded-lg border border-linea-fuerte p-3 text-sm text-tenue file:mr-3 file:rounded-lg file:border-0 file:bg-liga file:px-3 file:py-2 file:font-bold file:text-liga-texto"
            />
          </div>

          {subiendo && (
            <p className="text-sm font-semibold text-tenue">
              Subiendo logo…
            </p>
          )}

          {logo && (
            <img
              src={logo}
              alt="Logo del equipo"
              className="mx-auto h-24 w-24 object-contain"
            />
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="flex items-center gap-3 rounded-lg border border-linea-fuerte p-2 text-sm font-bold text-tinta">
              <input
                type="color"
                value={colorPrincipal || colorDeEquipo({ nombre: nombre || "Equipo" })}
                onChange={(e) => setColorPrincipal(e.target.value)}
                className="h-10 w-12 shrink-0 cursor-pointer rounded-lg"
                aria-label="Color principal del equipo"
              />
              Color principal
            </label>
            <label className="flex items-center gap-3 rounded-lg border border-linea-fuerte p-2 text-sm font-bold text-tinta">
              <input
                type="color"
                value={colorSecundario || "#ffffff"}
                onChange={(e) => setColorSecundario(e.target.value)}
                className="h-10 w-12 shrink-0 cursor-pointer rounded-lg"
                aria-label="Color secundario del equipo"
              />
              Color secundario
            </label>
          </div>

          <label className="flex items-center gap-3 text-sm font-bold text-tinta">
            <input
              type="checkbox"
              checked={activo}
              onChange={(e) => setActivo(e.target.checked)}
              className="h-5 w-5"
            />
            Activo
          </label>

          <Boton
            type="submit"
            tamano="lg"
            disabled={subiendo}
            cargando={guardando}
            className="w-full"
          >
            {editandoId ? "Actualizar equipo" : "Guardar equipo"}
          </Boton>
        </form>

        <hr className="my-8 border-linea" />
        </>)}

        <h2 className="mb-2 text-xl font-bold text-tinta">
          Equipos registrados ({equiposVisibles.length})
        </h2>

        <p className="mb-3 text-sm text-tenue">
          Los equipos inactivos conservan su historial y no ocupan cupo del plan.
        </p>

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

        <div className="space-y-3">
          {equiposVisibles.map((equipo) => (
            <div
              key={equipo.id}
              className="rounded-xl border border-linea bg-superficie p-4 text-tinta"
            >
              <p className="text-lg font-bold">
                {equipo.nombre}
                {equipo.activo === false && (
                  <span className="ml-2 rounded-full border border-linea px-2 py-0.5 align-middle text-xs font-bold text-tenue">
                    Inactivo
                  </span>
                )}
              </p>

              <p>Slug: {equipo.slug}</p>

              {esAdministrador && (
              <div className="mt-3 flex flex-col gap-2 md:flex-row">
                <Boton
                  variante="secundario"
                  onClick={() => editarEquipo(equipo)}
                >
                  Editar
                </Boton>

                <Boton
                  variante="secundario"
                  disabled={cambiandoId === equipo.id}
                  onClick={() => cambiarActivo(equipo)}
                >
                  {equipo.activo === false ? "Activar" : "Desactivar"}
                </Boton>

                <Boton
                  variante="peligro"
                  disabled={eliminandoId === equipo.id}
                  onClick={() => eliminarEquipo(equipo)}
                >
                  {eliminandoId === equipo.id ? "Eliminando…" : "Eliminar"}
                </Boton>
              </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

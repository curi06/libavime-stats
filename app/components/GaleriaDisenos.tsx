
"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useLiga } from "@/app/components/LigaContext";
import { esNativo, guardarArchivo } from "@/lib/guardar-archivo";

type Diseno = {
  id: string;
  titulo: string;
  tipo: "post" | "historia";
  url: string;
  creado_en: string;
  jugador: string | null;
  categoria: string | null;
  jornada: string | null;
};

export default function GaleriaDisenos() {
  const { liga, equipos: equiposLiga, ruta, nombre: nombreLiga, temporada } = useLiga();
  const idFiltros = useId();
const [esAdministrador, setEsAdministrador] = useState(false);
  const [disenos, setDisenos] = useState<Diseno[]>([]);
  const [borradores, setBorradores] = useState<Diseno[]>([]);
const [cargandoBorradores, setCargandoBorradores] = useState(false);
  const [todosLosJugadores, setTodosLosJugadores] = useState<
  { id: number; nombre: string; foto: string | null }[]
>([]);
  const [cargando, setCargando] = useState(true);
  const [filtroJugador, setFiltroJugador] = useState("Todos");
const [filtroCategoria, setFiltroCategoria] = useState("Todas");
const [filtroFormato, setFiltroFormato] = useState("Todos");
const [filtroJornada, setFiltroJornada] = useState("Todas");
  const [error, setError] = useState("");
  const [eliminando, setEliminando] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState("");
  const [errorBorradores, setErrorBorradores] = useState("");
const [publicandoBorrador, setPublicandoBorrador] = useState<string | null>(null);

  useEffect(() => {
    let activo = true;

    async function verificarAdministrador() {
      // Administra la galería quien es Administrador de ESTA liga; el
      // servidor decide (incluido el respaldo por correo de LIBAVIME).
      let esAdmin = false;
      try {
        const respuesta = await fetch(
          `/api/ligas/soy-admin?liga=${encodeURIComponent(liga.slug)}`,
          { cache: "no-store" }
        );
        const json = await respuesta.json();
        esAdmin = json?.esAdministrador === true;
      } catch {
        esAdmin = false;
      }
      if (activo) setEsAdministrador(esAdmin);
    }
    verificarAdministrador();

    return () => {
      activo = false;
    };
  }, [liga.slug]);



  useEffect(() => {
    let activo = true;

    async function cargarDisenos() {
      try {
        const respuesta = await fetch(`/api/disenos?liga=${liga.slug}`);
        const resultado = await respuesta.json();

        if (!respuesta.ok) {
          throw new Error(
            resultado.error || "No se pudieron cargar los diseños."
          );
        }

        if (activo) {
          setDisenos(resultado.disenos ?? []);
        }
      } catch (err) {
        if (activo) {
          setError(
            err instanceof Error
              ? err.message
              : "No se pudieron cargar los diseños."
          );
        }
      } finally {
        if (activo) setCargando(false);
      }
    }

   

    cargarDisenos();

    return () => {
      activo = false;
    };
  }, []);


  useEffect(() => {
    if (!esAdministrador) return;

    let activo = true;

    async function cargarBorradores() {
      setCargandoBorradores(true);
      setErrorBorradores("");

      try {
        const respuesta = await fetch(`/api/borradores?liga=${liga.slug}`);
        const resultado = await respuesta.json();

        if (!respuesta.ok) {
          throw new Error(
            resultado.error || "No se pudieron cargar los borradores."
          );
        }

        if (activo) {
          setBorradores(resultado.borradores ?? []);
        }
      } catch (err) {
        if (activo) {
          setErrorBorradores(
            err instanceof Error
              ? err.message
              : "No se pudieron cargar los borradores."
          );
        }
      } finally {
        if (activo) setCargandoBorradores(false);
      }
    }

    cargarBorradores();

    return () => {
      activo = false;
    };
  }, [esAdministrador]);


useEffect(() => {
  let activo = true;

  async function cargarJugadores() {
    try {
      const respuesta = await fetch(`/api/jugadores?liga=${liga.slug}`);
      const resultado = await respuesta.json();

      if (!respuesta.ok) {
        throw new Error("No se pudieron cargar los jugadores.");
      }

      if (activo) {
        setTodosLosJugadores(resultado.jugadores ?? []);
      }
    } catch (error) {
      console.error("Error cargando jugadores:", error);
    }
  }

  cargarJugadores();

  return () => {
    activo = false;
  };
}, []);



const jugadoresDisponibles = useMemo(
  () =>
    todosLosJugadores
      .map((jugador) => jugador.nombre)
      .sort((a, b) => a.localeCompare(b, "es")),
  [todosLosJugadores]
);


const jornadasDisponibles = useMemo(
  () =>
    Array.from(
      new Set(
        disenos
          .map((diseno) => diseno.jornada)
          .filter((jornada): jornada is string => Boolean(jornada))
      )
    ).sort((a, b) => b.localeCompare(a)),
  [disenos]
);

const disenosFiltrados = useMemo(
  () =>
    disenos.filter((diseno) => {
      const coincideJugador =
        filtroJugador === "Todos" ||
        diseno.jugador === filtroJugador;

      const coincideCategoria =
        filtroCategoria === "Todas" ||
        diseno.categoria === filtroCategoria;

      const coincideFormato =
        filtroFormato === "Todos" ||
        diseno.tipo === filtroFormato;

      const coincideJornada =
        filtroJornada === "Todas" ||
        diseno.jornada === filtroJornada;

      return (
        coincideJugador &&
        coincideCategoria &&
        coincideFormato &&
        coincideJornada
      );
    }),
  [
    disenos,
    filtroJugador,
    filtroCategoria,
    filtroFormato,
    filtroJornada,
  ]
);

const borradoresFiltrados = useMemo(
  () =>
    borradores.filter((diseno) => {
      const coincideJugador =
        filtroJugador === "Todos" ||
        diseno.jugador === filtroJugador;

      const coincideCategoria =
        filtroCategoria === "Todas" ||
        diseno.categoria === filtroCategoria;

      const coincideFormato =
        filtroFormato === "Todos" ||
        diseno.tipo === filtroFormato;

      const coincideJornada =
        filtroJornada === "Todas" ||
        diseno.jornada === filtroJornada;

      return (
        coincideJugador &&
        coincideCategoria &&
        coincideFormato &&
        coincideJornada
      );
    }),
  [
    borradores,
    filtroJugador,
    filtroCategoria,
    filtroFormato,
    filtroJornada,
  ]
);

async function publicarBorrador(diseno: Diseno) {
  const confirmado = window.confirm(
    `¿Deseas publicar "${diseno.titulo}" en la galería de ${nombreLiga}?`
  );

  if (!confirmado) return;

  setPublicandoBorrador(diseno.id);
  setMensaje("");
  setErrorBorradores("");

  try {
    const respuesta = await fetch(`/api/disenos?liga=${liga.slug}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ id: diseno.id }),
    });

    const resultado = await respuesta.json();

    if (!respuesta.ok) {
      throw new Error(
        resultado.error || "No se pudo publicar el borrador."
      );
    }

    setBorradores((actuales) =>
      actuales.filter((item) => item.id !== diseno.id)
    );

    setDisenos((actuales) => [
      resultado.diseno,
      ...actuales.filter((item) => item.id !== diseno.id),
    ]);

    setMensaje(
      `¡"${diseno.titulo}" se publicó correctamente en la galería!`
    );
  } catch (err) {
    setErrorBorradores(
      err instanceof Error
        ? err.message
        : "No se pudo publicar el borrador."
    );
  } finally {
    setPublicandoBorrador(null);
  }
}


  // En la app (WKWebView) el enlace con attachment no descarga: se baja y se comparte.
  async function descargarEnApp(e: React.MouseEvent, diseno: Diseno) {
    if (!esNativo()) return;
    e.preventDefault();
    try {
      const r = await fetch(`/api/disenos/descargar?id=${encodeURIComponent(diseno.id)}`);
      if (!r.ok) throw new Error("respuesta no válida");
      const nombre = (diseno.titulo || "diseno").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9-_ ]/g, "").trim().replace(/\s+/g, "-") || "diseno";
      await guardarArchivo(await r.blob(), `${nombre}.jpg`, "image/jpeg");
    } catch (err) {
      console.error("No se pudo guardar el diseño:", err);
      alert("No se pudo descargar el diseño. Inténtalo de nuevo.");
    }
  }

  async function eliminarDiseno(diseno: Diseno, esBorrador = false) {
    const mostrarError = esBorrador ? setErrorBorradores : setError;
    const confirmado = window.confirm(
      `¿Seguro que deseas eliminar "${diseno.titulo}"? Esta acción no se puede deshacer.`
    );

    if (!confirmado) return;

    setEliminando(diseno.id);
    setMensaje("");
    mostrarError("");

    try {
      const respuesta = await fetch(
        `/api/disenos?id=${encodeURIComponent(diseno.id)}`,
        { method: "DELETE" }
      );

      const resultado = await respuesta.json();

      if (!respuesta.ok) {
        throw new Error(
          resultado.error || "No se pudo eliminar la publicación."
        );
      }

      const quitar = (actuales: Diseno[]) =>
        actuales.filter((item) => item.id !== diseno.id);
      if (esBorrador) setBorradores(quitar);
      else setDisenos(quitar);
      setMensaje(`${esBorrador ? "El borrador" : "La publicación"} se eliminó correctamente.`);
    } catch (err) {
      mostrarError(
        err instanceof Error
          ? err.message
          : `No se pudo eliminar ${esBorrador ? "el borrador" : "la publicación"}.`
      );
    } finally {
      setEliminando(null);
    }
  }

  return (
    <section
      id="galeria-disenos"
      className="my-12 rounded-3xl border border-linea bg-superficie p-5 md:p-8"
    >
      <div className="mb-7 text-center">
        <p className="text-sm font-black uppercase tracking-[0.25em] text-liga">
          Contenido oficial
        </p>

        <h2 className="mt-2 text-3xl font-black text-tinta md:text-4xl">
          Galería de diseños {nombreLiga}
        </h2>

        <p className="mx-auto mt-3 max-w-2xl text-tenue">
          Descarga los flyers, publicaciones e historias creados para
          compartir la actividad de nuestra liga.
        </p>
      </div>

<div className="mb-8 rounded-2xl border border-linea bg-fondo p-4 md:p-6">
  <h3 className="mb-4 text-lg font-black text-tinta">
    Encuentra tu diseño
  </h3>

  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
    <div>
      <label htmlFor={`${idFiltros}-jugador`} className="mb-2 block text-sm font-bold text-tenue">
        1. Jugador
      </label>
      <select
        id={`${idFiltros}-jugador`}
        value={filtroJugador}
        onChange={(e) => setFiltroJugador(e.target.value)}
        className="w-full rounded-xl border border-linea-fuerte bg-superficie p-3"
      >
        <option value="Todos">Todos los jugadores</option>
        {jugadoresDisponibles.map((nombre) => (
          <option key={nombre} value={nombre}>
            {nombre}
          </option>
        ))}
      </select>
    </div>

    <div>
      <label htmlFor={`${idFiltros}-tipo`} className="mb-2 block text-sm font-bold text-tenue">
        2. Tipo de diseño
      </label>
      <select
        id={`${idFiltros}-tipo`}
        value={filtroCategoria}
        onChange={(e) => setFiltroCategoria(e.target.value)}
        className="w-full rounded-xl border border-linea-fuerte bg-superficie p-3"
      >
        <option value="Todas">Todos los diseños</option>
        <option value="jugador">Jugador</option>
        <option value="lideres">Líderes</option>
        <option value="posiciones">Posiciones</option>
        <option value="destacados">Destacados de la jornada</option>
      </select>
    </div>

    <div>
      <label htmlFor={`${idFiltros}-formato`} className="mb-2 block text-sm font-bold text-tenue">
        3. Formato
      </label>
      <select
        id={`${idFiltros}-formato`}
        value={filtroFormato}
        onChange={(e) => setFiltroFormato(e.target.value)}
        className="w-full rounded-xl border border-linea-fuerte bg-superficie p-3"
      >
        <option value="Todos">Todos los formatos</option>
        <option value="post">Post de Instagram</option>
        <option value="historia">Historia de Instagram</option>
      </select>
    </div>

    <div>
      <label htmlFor={`${idFiltros}-jornada`} className="mb-2 block text-sm font-bold text-tenue">
        4. Jornada
      </label>
      <select
        id={`${idFiltros}-jornada`}
        value={filtroJornada}
        onChange={(e) => setFiltroJornada(e.target.value)}
        className="w-full rounded-xl border border-linea-fuerte bg-superficie p-3"
      >
        <option value="Todas">Todas las jornadas</option>
        {jornadasDisponibles.map((jornada) => (
          <option key={jornada} value={jornada}>
            {jornada}
          </option>
        ))}
      </select>
    </div>
  </div>

  <button
    type="button"
    onClick={() => {
      setFiltroJugador("Todos");
      setFiltroCategoria("Todas");
      setFiltroFormato("Todos");
      setFiltroJornada("Todas");
    }}
    className="mt-4 rounded-xl border border-linea-fuerte bg-superficie px-4 py-2 font-bold text-tinta hover:bg-fondo"
  >
    Limpiar filtros
  </button>
</div>

{esAdministrador && (
  <section className="mb-10 rounded-2xl border-2 border-alerta/30 bg-alerta/5 p-5 md:p-6">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="text-xl font-black text-tinta">
          Borradores privados
        </h3>
        <p className="mt-1 text-sm text-tenue">
          Diseños guardados que todavía no se han publicado.
        </p>
      </div>

      <span className="rounded-full bg-alerta/15 px-3 py-1 text-sm font-bold text-alerta">
        {borradores.length} borradores
      </span>
    </div>

    {cargandoBorradores && (
      <p className="py-5 text-center text-tenue">
        Cargando borradores...
      </p>
    )}

    {errorBorradores && (
      <p
        role="alert"
        className="rounded-xl bg-error/10 p-4 text-error"
      >
        {errorBorradores}
      </p>
    )}

    {!cargandoBorradores &&
      !errorBorradores &&
      borradores.length === 0 && (
        <div className="rounded-xl border border-dashed border-alerta/40 bg-superficie p-6 text-center">
          <p className="font-bold text-tinta">
            Todavía no tienes borradores.
          </p>
          <p className="mt-2 text-sm text-tenue">
            Cuando guardes un diseño sin publicarlo desde el editor,
            aparecerá aquí.
          </p>
        </div>
      )}

    {!cargandoBorradores &&
      borradoresFiltrados.length > 0 && (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {borradoresFiltrados.map((diseno) => (
            <article
              key={diseno.id}
              className="overflow-hidden rounded-2xl border border-alerta/30 bg-superficie"
            >
              <a
                href={diseno.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Ver borrador: ${diseno.titulo}`}
                className="block bg-fondo"
              >
                <img
                  src={diseno.url}
                  alt={diseno.titulo}
                  loading="lazy"
                  className="mx-auto max-h-[480px] w-full object-contain"
                />
              </a>

              <div className="p-4">
                <span className="inline-block rounded-full bg-alerta/10 px-3 py-1 text-xs font-black uppercase text-alerta">
                  {diseno.tipo === "historia"
                    ? "Historia 9:16"
                    : "Post 4:5"}
                </span>

                <h4 className="mt-3 font-black text-tinta">
                  {diseno.titulo}
                </h4>

                {diseno.jugador && (
                  <p className="mt-1 text-sm text-tenue">
                    Jugador: {diseno.jugador}
                  </p>
                )}

                {diseno.jornada && (
                  <p className="mt-1 text-sm text-tenue">
                    Jornada: {diseno.jornada}
                  </p>
                )}

                <p className="mt-2 text-xs text-alerta">
                  Guardado el{" "}
                  {new Date(diseno.creado_en).toLocaleDateString("es-DO")}
                </p>

                <a
                  href={diseno.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 flex w-full items-center justify-center rounded-xl border border-linea-fuerte px-4 py-3 text-center font-bold text-tinta transition hover:bg-fondo"
                >
                  Ver o descargar diseño
                </a>

<button
  type="button"
  onClick={() => publicarBorrador(diseno)}
  disabled={publicandoBorrador !== null || eliminando !== null}
  className="mt-3 flex w-full items-center justify-center rounded-xl bg-exito px-4 py-3 text-center font-black text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
>
  {publicandoBorrador === diseno.id
    ? "Publicando..."
    : "Publicar diseño"}
</button>

<button
  type="button"
  onClick={() => eliminarDiseno(diseno, true)}
  disabled={publicandoBorrador !== null || eliminando !== null}
  className="mt-3 flex w-full items-center justify-center rounded-xl border border-error/30 bg-superficie px-4 py-3 text-center font-bold text-error transition hover:bg-error/5 disabled:cursor-not-allowed disabled:opacity-50"
>
  {eliminando === diseno.id ? "Eliminando..." : "Eliminar borrador"}
</button>

              </div>
            </article>
          ))}
        </div>
      )}

    {!cargandoBorradores &&
      !errorBorradores &&
      borradores.length > 0 &&
      borradoresFiltrados.length === 0 && (
        <p className="rounded-xl bg-superficie p-5 text-center text-tenue">
          No hay borradores que coincidan con los filtros seleccionados.
        </p>
      )}
  </section>
)}



      {cargando && (
        <p className="py-8 text-center text-tenue">
          Cargando diseños...
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="mb-4 rounded-xl bg-error/10 p-4 text-center text-error"
        >
          {error}
        </p>
      )}

      {mensaje && (
        <p
          role="status"
          className="mb-4 rounded-xl bg-exito/10 p-4 text-center text-exito"
        >
          {mensaje}
        </p>
      )}

      {!cargando && !error && disenos.length === 0 && (
        <div className="rounded-2xl bg-fondo p-8 text-center">
          <p className="text-lg font-bold text-tinta">
            Próximamente, nuevos diseños
          </p>
          <p className="mt-2 text-sm text-tenue">
            Los diseños publicados desde el editor de Instagram aparecerán aquí.
          </p>
        </div>
      )}



      {disenos.length > 0 &&
  (
    filtroJugador !== "Todos" ||
    filtroCategoria !== "Todas" ||
    filtroFormato !== "Todos" ||
    filtroJornada !== "Todas"
  ) && (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {disenosFiltrados.map((diseno) => (
            <article
              key={diseno.id}
              className="overflow-hidden rounded-2xl border border-linea bg-superficie"
            >
              <a
                href={diseno.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Ver imagen: ${diseno.titulo}`}
                className="block bg-fondo"
              >
                <img
                  src={diseno.url}
                  alt={diseno.titulo}
                  loading="lazy"
                  className="mx-auto max-h-[480px] w-full object-contain"
                />
              </a>

              <div className="p-4">
                <span className="inline-block rounded-full bg-liga-suave px-3 py-1 text-xs font-black uppercase text-liga">
                  {diseno.tipo === "historia" ? "Historia 9:16" : "Post 4:5"}
                </span>

                <h3 className="mt-3 font-black text-tinta">
                  {diseno.titulo}
                </h3>

                
<a
  href={`/api/disenos/descargar?id=${encodeURIComponent(diseno.id)}`}
  onClick={(e) => void descargarEnApp(e, diseno)}
  className="mt-4 flex w-full items-center justify-center rounded-xl bg-liga px-4 py-3 text-center font-black text-liga-texto transition hover:brightness-110"
>
  ↓ Descargar PNG
</a>



{esAdministrador && (
  <button
    type="button"
    onClick={() => eliminarDiseno(diseno)}
    disabled={eliminando !== null}
    className="mt-3 w-full rounded-xl border border-error/30 bg-superficie px-4 py-3 font-bold text-error transition hover:bg-error/5 disabled:cursor-not-allowed disabled:opacity-50"
  >
    {eliminando === diseno.id
      ? "Eliminando..."
      : "Eliminar publicación"}
  </button>
)}

              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

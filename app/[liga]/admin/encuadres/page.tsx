
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLiga } from "@/app/components/LigaContext";
import { estiloFotoConAjuste, fotoJugadorDiseno, separarEncuadres } from "@/lib/fotos-jugadores";
import { Aviso, Boton, Campo, Tarjeta, TituloPagina } from "@/app/components/ui";
import { SoloLectura, useRol } from "@/app/components/admin/RolContext";

type Jugador = {
  id: string | number;
  nombre: string;
  foto?: string | null;
};

type AjusteFormato = {
  x: number;
  y: number;
  zoom: number;
};

type Encuadre = {
  x: number;
  y: number;
  zoom: number;
  /** 2 = encuadre sobre el centrado automático (los antiguos ya no se aplican). */
  v?: number;
  post?: AjusteFormato;
  historia?: AjusteFormato;
};

type Configuracion = {
  version: number;
  jugadores: Record<string, Encuadre>;
};

const ENCUADRE_INICIAL: Encuadre = {
  x: 0,
  y: 0,
  zoom: 1,
};



export default function EncuadresPage() {
  const { liga, equipos: equiposLiga, ruta, nombre: nombreLiga, temporada } = useLiga();
  const { esAdministrador } = useRol();
  const [jugadores, setJugadores] = useState<Jugador[]>([]);
  const [jugadorId, setJugadorId] = useState("");
  const [formato, setFormato] = useState<"post" | "historia">("post");
  const [encuadres, setEncuadres] = useState<Record<string, Encuadre>>({});
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [arrastrando, setArrastrando] = useState(false);

  const marcoRef = useRef<HTMLDivElement>(null);
  const encuadresAntiguosRef = useRef<Record<string, Encuadre>>({});
  const arrastreRef = useRef({
    x: 0,
    y: 0,
    origenX: 0,
    origenY: 0,
  });

  const jugador = jugadores.find(
    (item) => String(item.id) === jugadorId
  );

  const encuadreGuardado = jugador
  ? encuadres[String(jugador.id)] ?? ENCUADRE_INICIAL
  : ENCUADRE_INICIAL;

const encuadre = {
  ...ENCUADRE_INICIAL,
  ...(formato === "post"
    ? encuadreGuardado.post ?? encuadreGuardado
    : encuadreGuardado.historia ?? encuadreGuardado),
};

  useEffect(() => {
    let activo = true;

    async function cargar() {
      try {
        const [respuestaJugadores, respuestaEncuadres] = await Promise.all([
          fetch(`/api/jugadores?liga=${liga.slug}&activos=1`, { cache: "no-store" }),
          fetch(`/api/encuadres?liga=${liga.slug}`, { cache: "no-store" }),
        ]);

        if (!respuestaJugadores.ok) {
          throw new Error("No se pudieron cargar los jugadores.");
        }

        if (!respuestaEncuadres.ok) {
          throw new Error("No se pudieron cargar los encuadres.");
        }

        const datosJugadores = await respuestaJugadores.json();
        const datosEncuadres: Configuracion =
          await respuestaEncuadres.json();

        if (!activo) return;

        const lista: Jugador[] = datosJugadores.jugadores ?? [];

        setJugadores(lista);
        // Igual que en el editor de Instagram: los encuadres antiguos no se
        // aplican, pero se conservan al guardar.
        const { nuevos, antiguos } = separarEncuadres<Encuadre>(datosEncuadres.jugadores);
        encuadresAntiguosRef.current = antiguos;
        setEncuadres(nuevos);

        if (lista.length) {
          setJugadorId(String(lista[0].id));
        }
      } catch (error) {
  console.error("Error al cargar el editor de encuadres:", error);

  if (activo) {
    setMensaje(
      error instanceof Error
        ? `Error: ${error.message}`
        : "Ocurrió un error al cargar el editor."
    );
  }

      } finally {
        if (activo) setCargando(false);
      }
    }

    cargar();

    return () => {
      activo = false;
    };
  }, []);

  const actualizarEncuadre = useCallback(
  (cambios: Partial<AjusteFormato>) => {
    if (!jugador) return;

    const id = String(jugador.id);

    setEncuadres((actuales) => {
      const anterior = actuales[id] ?? ENCUADRE_INICIAL;

      const basePost = anterior.post ?? anterior;
      const baseHistoria = anterior.historia ?? anterior;

      return {
        ...actuales,
        [id]: {
          ...anterior,
          v: 2,
          [formato]: {
            ...(formato === "post" ? basePost : baseHistoria),
            ...cambios,
          },
        },
      };
    });
  },
  [jugador, formato]
);

  function iniciarArrastre(e: React.PointerEvent<HTMLDivElement>) {
    if (!marcoRef.current) return;

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setArrastrando(true);

    arrastreRef.current = {
      x: e.clientX,
      y: e.clientY,
      origenX: encuadre.x,
      origenY: encuadre.y,
    };
  }

  function moverFoto(e: React.PointerEvent<HTMLDivElement>) {
    if (!arrastrando || !marcoRef.current) return;

    // El ajuste se aplica con translate(%), que se mide sobre la propia foto.
    const foto = marcoRef.current.querySelector("img");
    const ancho = foto?.offsetWidth || marcoRef.current.offsetWidth;
    const alto = foto?.offsetHeight || marcoRef.current.offsetHeight;

    actualizarEncuadre({
      x:
        arrastreRef.current.origenX +
        ((e.clientX - arrastreRef.current.x) / ancho) * 100,
      y:
        arrastreRef.current.origenY +
        ((e.clientY - arrastreRef.current.y) / alto) * 100,
    });
  }

  async function guardarEncuadre() {
    setGuardando(true);
    setMensaje("");

    try {
      const respuesta = await fetch(`/api/encuadres?liga=${liga.slug}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: 1,
          jugadores: { ...encuadresAntiguosRef.current, ...encuadres },
        }),
      });

      const resultado = await respuesta.json();

      if (!respuesta.ok) {
        throw new Error(resultado.error ?? "No se pudo guardar.");
      }

      setMensaje("Encuadre guardado correctamente.");
    } catch (error) {
      setMensaje(
        error instanceof Error
          ? error.message
          : "No se pudo guardar el encuadre."
      );
    } finally {
      setGuardando(false);
    }
  }

  function restablecer() {
    actualizarEncuadre(ENCUADRE_INICIAL);
    setMensaje("Encuadre restablecido. Guarda para conservar el cambio.");
  }

  return (
    <div className="mx-auto max-w-5xl">
      <TituloPagina subtitulo="Arrastra cada fotografía para centrarla y ajusta el zoom.">
        Encuadres de jugadores
      </TituloPagina>

      <SoloLectura />

      {cargando ? (
        <p className="mt-8 text-tenue">Cargando jugadores...</p>
      ) : (
        <div className="mt-6 grid gap-6 md:grid-cols-[280px_1fr]">
          <Tarjeta className="space-y-4">
            <Campo
              como="select"
              etiqueta="Formato del encuadre"
              value={formato}
              onChange={(e) =>
                setFormato(e.target.value as "post" | "historia")
              }
            >
              <option value="post">Post</option>
              <option value="historia">Historia</option>
            </Campo>

            <Campo
              como="select"
              etiqueta="Seleccionar jugador"
              value={jugadorId}
              onChange={(e) => {
                setJugadorId(e.target.value);
                setMensaje("");
              }}
            >
              {jugadores.map((item) => (
                <option key={item.id} value={String(item.id)}>
                  {item.nombre}
                </option>
              ))}
            </Campo>

            {esAdministrador && (<>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="zoom-encuadre"
                className="text-sm font-bold text-tinta"
              >
                Zoom: {encuadre.zoom.toFixed(2)}×
              </label>

              <input
                id="zoom-encuadre"
                aria-label="Zoom de la fotografía"
                type="range"
                min="0.5"
                max="2.5"
                step="0.05"
                value={encuadre.zoom}
                onChange={(e) =>
                  actualizarEncuadre({ zoom: Number(e.target.value) })
                }
                className="w-full accent-liga"
              />
            </div>

            <Boton
              variante="secundario"
              onClick={restablecer}
              className="w-full"
            >
              Restablecer encuadre
            </Boton>

            <Boton
              variante="primario"
              onClick={guardarEncuadre}
              disabled={!jugador}
              cargando={guardando}
              textoCargando="Guardando..."
              className="w-full"
            >
              Guardar encuadre
            </Boton>
            </>)}

            {mensaje && (
              <Aviso
                tipo={
                  mensaje === "Encuadre guardado correctamente."
                    ? "exito"
                    : mensaje.startsWith("Encuadre restablecido")
                      ? "info"
                      : "error"
                }
              >
                {mensaje}
              </Aviso>
            )}
          </Tarjeta>

          <Tarjeta titulo="Vista previa · cintura hacia arriba">

              <div
                ref={marcoRef}
                onPointerDown={iniciarArrastre}
                onPointerMove={moverFoto}
                onPointerUp={() => setArrastrando(false)}
                onPointerCancel={() => setArrastrando(false)}
                onLostPointerCapture={() => setArrastrando(false)}
                className="relative mx-auto h-[480px] w-full max-w-[360px] cursor-grab touch-none overflow-hidden rounded-2xl border border-linea-fuerte bg-fondo active:cursor-grabbing"
              >
                {jugador && fotoJugadorDiseno(jugador, liga.slug) ? (
                  <img
                    key={jugador.id}
                    src={fotoJugadorDiseno(jugador, liga.slug)}
                    alt={jugador.nombre}
                    draggable={false}
                    className="pointer-events-none max-w-none select-none"
                    style={estiloFotoConAjuste(fotoJugadorDiseno(jugador, liga.slug), 0.5, encuadre, "%")}
                  />
                ) : (
                  <p className="p-5 text-tenue">
                    {jugador
                      ? "Este jugador no tiene foto. Súbela en la sección Jugadores para poder encuadrarla."
                      : "No hay jugadores disponibles."}
                  </p>
                )}

                <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-white/30" />
              </div>

              <p className="mt-3 text-sm text-tenue">
                Arrastra la foto dentro del marco. Los encuadres guardados aquí
                se usan en el editor de Instagram. Es un ajuste aproximado: cada
                plantilla de Instagram usa un marco distinto, así que para el
                resultado exacto afina la foto en el editor de Instagram, en
                cada tipo de publicación.
              </p>
          </Tarjeta>
        </div>
      )}
    </div>
  );
}

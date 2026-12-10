"use client";

import Image from "next/image";
import { useMemo, useRef, useState } from "react";
import { guardarArchivo } from "@/lib/guardar-archivo";
import { Download, Trophy } from "lucide-react";

type JugadorTop = {
  id: number;
  nombre: string | null;
  equipo: string | null;
  foto: string | null;
  partidosJugados: number;
  ppg: number;
  rpg: number;
  apg: number;
};

type Props = {
  jugadores: JugadorTop[];
  partidosPorEquipo: Record<string, number>;
  nombreLiga: string;
  temporada: string;
  fase: string;
};

const normalizarEquipo = (valor: string | null) =>
  String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

const nombreArchivo = (valor: string) =>
  valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();

const iniciales = (nombre: string) =>
  nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((parte) => parte.charAt(0))
    .join("")
    .toUpperCase();

export default function TopQuintetosPromedios({
  jugadores,
  partidosPorEquipo,
  nombreLiga,
  temporada,
  fase,
}: Props) {
  const tarjetasRef = useRef<Array<HTMLElement | null>>([]);
  const [descargando, setDescargando] = useState<number | null>(null);
  const [error, setError] = useState("");

  const ranking = useMemo(() => {
    const elegibles = jugadores
      .filter((jugador) => {
        const juegosEquipo = partidosPorEquipo[normalizarEquipo(jugador.equipo)] ?? 0;
        return (
          jugador.nombre?.trim() &&
          juegosEquipo > 0 &&
          jugador.partidosJugados > 0 &&
          jugador.partidosJugados / juegosEquipo >= 0.6 &&
          (jugador.ppg > 0 || jugador.rpg > 0 || jugador.apg > 0)
        );
      })
      .map((jugador) => ({
        ...jugador,
        promedio: Number(((jugador.ppg + jugador.rpg + jugador.apg) / 3).toFixed(2)),
      }))
      .sort(
        (a, b) =>
          b.promedio - a.promedio ||
          b.ppg - a.ppg ||
          b.partidosJugados - a.partidosJugados ||
          String(a.nombre).localeCompare(String(b.nombre), "es")
      );

    return elegibles.slice(0, 15).map((jugador, indice) => ({
      ...jugador,
      puesto: indice + 1,
    }));
  }, [jugadores, partidosPorEquipo]);

  const quintetos = [ranking.slice(0, 5), ranking.slice(5, 10), ranking.slice(10, 15)];

  async function descargarQuinteto(indice: number) {
    const tarjeta = tarjetasRef.current[indice];
    const jugadoresQuinteto = quintetos[indice];
    if (!tarjeta || !jugadoresQuinteto?.length) return;

    setDescargando(indice);
    setError("");

    try {
      await document.fonts.ready;
      const imagenes = Array.from(tarjeta.querySelectorAll("img"));
      await Promise.all(imagenes.map((imagen) => imagen.decode().catch(() => undefined)));

      const { width, height } = tarjeta.getBoundingClientRect();
      const { toPng } = await import("html-to-image");
      const png = await toPng(tarjeta, {
        cacheBust: true,
        pixelRatio: 3,
        width,
        height,
        canvasWidth: 1080,
        canvasHeight: 1350,
        backgroundColor: "#0b1732",
      });

      const primero = jugadoresQuinteto[0].puesto;
      const ultimo = jugadoresQuinteto[jugadoresQuinteto.length - 1].puesto;
      const nombre = nombreArchivo(nombreLiga) || "liga";
      await guardarArchivo(
        png,
        `${nombre}-${temporada}-top15-quinteto-${indice + 1}-puestos-${primero}-${ultimo}.png`,
        "image/png"
      );
    } catch (errorDescarga) {
      console.error("Error generando imagen del quinteto:", errorDescarga);
      setError("No se pudo generar la imagen. Inténtalo de nuevo.");
    } finally {
      setDescargando(null);
    }
  }

  return (
    <section className="mb-10" aria-labelledby="titulo-top-quintetos">
      <div className="mb-7 text-center">
        <div className="inline-flex items-center gap-3 text-liga">
          <Trophy size={30} aria-hidden="true" />
          <h2 id="titulo-top-quintetos" className="text-xl font-extrabold tracking-tight text-tinta md:text-2xl">
            Top 15 · Tres quintetos
          </h2>
        </div>
        <p className="mx-auto mt-3 max-w-3xl text-sm font-semibold text-tenue sm:text-base">
          {fase} · {temporada} · Ordenados por el promedio de puntos, rebotes y asistencias por partido.
        </p>
        <p className="mx-auto mt-1 max-w-3xl text-xs text-tenue sm:text-sm">
          Promedio = (PPG + RPG + APG) ÷ 3 · Elegibles con al menos el 60% de los partidos de su equipo.
        </p>
      </div>

      {error && (
        <p className="mb-5 rounded-xl border border-error bg-superficie p-3 text-center text-sm font-bold text-error" role="alert">
          {error}
        </p>
      )}

      {ranking.length === 0 ? (
        <div className="rounded-2xl border border-linea bg-superficie p-8 text-center">
          <p className="font-bold text-tinta">Todavía no hay suficientes estadísticas para formar los quintetos.</p>
          <p className="mt-2 text-sm text-tenue">Se necesitan partidos finalizados y jugadores con participación mínima en esta fase.</p>
        </div>
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-sm text-tenue">
            <p>Se muestran {ranking.length} jugador{ranking.length === 1 ? "" : "es"} elegible{ranking.length === 1 ? "" : "s"}.</p>
            <p>Las imágenes se descargan en formato de publicación 1080 × 1350.</p>
          </div>

          <div className="grid items-start gap-6 md:grid-cols-2 xl:grid-cols-3">
            {quintetos.map((grupo, indice) => {
              if (grupo.length === 0) return null;
              const primero = grupo[0].puesto;
              const ultimo = grupo[grupo.length - 1].puesto;
              const acento = ["#fbbf24", "#38bdf8", "#c084fc"][indice];

              return (
                <div key={indice} className="mx-auto w-full max-w-[390px]">
                  <article
                    ref={(elemento) => {
                      tarjetasRef.current[indice] = elemento;
                    }}
                    className="relative flex aspect-[4/5] w-full flex-col overflow-hidden rounded-[1.75rem] border border-white/20 p-5 text-white shadow-2xl sm:p-6"
                    style={{
                      background: `radial-gradient(circle at 95% 3%, ${acento}4a, transparent 32%), linear-gradient(145deg, #101c38 0%, #132b50 58%, #08152c 100%)`,
                    }}
                  >
                    <header className="mb-3 border-b border-white/15 pb-3">
                      <div className="flex items-center justify-between gap-3 text-[10px] font-black uppercase tracking-[0.18em] text-white/70 sm:text-xs">
                        <span className="truncate">{nombreLiga}</span>
                        <span className="shrink-0">{temporada}</span>
                      </div>
                      <p className="mt-3 text-[10px] font-black uppercase tracking-[0.24em] sm:text-xs" style={{ color: acento }}>
                        Top 15 · Puestos {primero}–{ultimo}
                      </p>
                      <h3 className="mt-1 text-2xl font-black uppercase leading-none tracking-tight sm:text-3xl">
                        Quinteto {indice + 1}
                      </h3>
                      <p className="mt-1 text-[10px] font-semibold text-white/65 sm:text-xs">
                        {fase} · Promedio estadístico
                      </p>
                    </header>

                    <ol className="flex min-h-0 flex-1 flex-col justify-center gap-2">
                      {grupo.map((jugador) => {
                        const foto = jugador.foto && (jugador.foto.startsWith("http") || jugador.foto.startsWith("/"))
                          ? jugador.foto
                          : null;
                        const juegosEquipo = partidosPorEquipo[normalizarEquipo(jugador.equipo)] ?? 0;

                        return (
                          <li key={jugador.id} className="flex min-w-0 items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.07] px-2 py-2 sm:gap-3 sm:px-3">
                            <span className="w-6 shrink-0 text-center text-lg font-black" style={{ color: acento }}>
                              {jugador.puesto}
                            </span>
                            <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full border-2 border-white/35 bg-white/10 sm:h-12 sm:w-12">
                              {foto ? (
                                <Image
                                  src={foto}
                                  alt={jugador.nombre ?? "Jugador"}
                                  fill
                                  unoptimized
                                  crossOrigin="anonymous"
                                  loading="eager"
                                  sizes="48px"
                                  className="object-cover"
                                />
                              ) : (
                                <span className="flex h-full items-center justify-center text-xs font-black text-white/80">
                                  {iniciales(jugador.nombre ?? "")}
                                </span>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-black leading-tight sm:text-sm">{jugador.nombre}</p>
                              <p className="mt-1 truncate text-[10px] font-semibold text-white/65 sm:text-xs">
                                {jugador.equipo ?? "Sin equipo"} · JJ {jugador.partidosJugados}/{juegosEquipo}
                              </p>
                            </div>
                            <div className="shrink-0 text-right">
                              <p className="text-lg font-black leading-none sm:text-xl" style={{ color: acento }}>{jugador.promedio.toFixed(2)}</p>
                              <p className="mt-1 whitespace-nowrap text-[8px] font-bold text-white/70 sm:text-[9px]">
                                P {jugador.ppg.toFixed(1)} · R {jugador.rpg.toFixed(1)} · A {jugador.apg.toFixed(1)}
                              </p>
                            </div>
                          </li>
                        );
                      })}
                    </ol>

                    <footer className="mt-3 border-t border-white/15 pt-2 text-center text-[8px] font-black uppercase tracking-[0.2em] text-white/55 sm:text-[9px]">
                      PTS · REB · AST · {nombreLiga}
                    </footer>
                  </article>

                  <button
                    type="button"
                    onClick={() => void descargarQuinteto(indice)}
                    disabled={descargando !== null}
                    className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-liga px-4 py-3 text-sm font-black text-liga-texto transition hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
                  >
                    <Download size={17} aria-hidden="true" />
                    {descargando === indice ? "Generando imagen…" : `Descargar Quinteto ${indice + 1}`}
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

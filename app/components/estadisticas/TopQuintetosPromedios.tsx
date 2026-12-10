"use client";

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

type JugadorRanking = JugadorTop & { valoracion: number; puesto: number; juegosEquipo: number };

/** Participación mínima: el jugador debe haber jugado el 60% de los partidos de su equipo. */
const PARTICIPACION_MINIMA = 0.6;

/** Oro, plata y bronce: 1.er, 2.º y 3.er quinteto. */
const QUINTETOS = [
  { titulo: "1.er Quinteto", acento: "#fbbf24", suave: "rgba(251,191,36,0.16)" },
  { titulo: "2.º Quinteto", acento: "#cbd5e1", suave: "rgba(203,213,225,0.14)" },
  { titulo: "3.er Quinteto", acento: "#e0915a", suave: "rgba(205,127,50,0.18)" },
] as const;

const normalizarEquipo = (valor: string | null) =>
  String(valor ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

const nombreArchivo = (valor: string) =>
  valor
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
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

const fotoValida = (foto: string | null) =>
  foto && (foto.startsWith("http") || foto.startsWith("/")) ? foto : null;

/** Foto redonda del jugador (o sus iniciales). Se usa <img> para que la exportación a PNG la incluya. */
function Foto({ jugador, tamano, borde }: { jugador: JugadorRanking; tamano: number; borde: string }) {
  const foto = fotoValida(jugador.foto);
  return (
    <div
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/10 font-black text-white/80"
      style={{ width: tamano, height: tamano, border: `3px solid ${borde}`, fontSize: tamano * 0.32 }}
    >
      {foto ? (
        // eslint-disable-next-line @next/next/no-img-element -- la exportación con html-to-image necesita <img> directo
        <img src={foto} alt="" crossOrigin="anonymous" className="h-full w-full object-cover" />
      ) : (
        <span aria-hidden="true">{iniciales(jugador.nombre ?? "")}</span>
      )}
    </div>
  );
}

export default function TopQuintetosPromedios({ jugadores, partidosPorEquipo, nombreLiga, temporada, fase }: Props) {
  const plantillasRef = useRef<Array<HTMLDivElement | null>>([]);
  const [descargando, setDescargando] = useState<number | null>(null);
  const [error, setError] = useState("");

  const ranking = useMemo<JugadorRanking[]>(() => {
    return jugadores
      .map((jugador) => ({
        ...jugador,
        juegosEquipo: partidosPorEquipo[normalizarEquipo(jugador.equipo)] ?? 0,
        // Valoración por partido: puntos + rebotes + asistencias (PRA).
        valoracion: Number((jugador.ppg + jugador.rpg + jugador.apg).toFixed(1)),
      }))
      .filter(
        (jugador) =>
          jugador.nombre?.trim() &&
          jugador.juegosEquipo > 0 &&
          jugador.partidosJugados / jugador.juegosEquipo >= PARTICIPACION_MINIMA &&
          jugador.valoracion > 0
      )
      .sort(
        (a, b) =>
          b.valoracion - a.valoracion ||
          b.ppg - a.ppg ||
          b.partidosJugados - a.partidosJugados ||
          String(a.nombre).localeCompare(String(b.nombre), "es")
      )
      .slice(0, 15)
      .map((jugador, indice) => ({ ...jugador, puesto: indice + 1 }));
  }, [jugadores, partidosPorEquipo]);

  const quintetos = [ranking.slice(0, 5), ranking.slice(5, 10), ranking.slice(10, 15)];

  async function descargarQuinteto(indice: number) {
    const plantilla = plantillasRef.current[indice];
    if (!plantilla || !quintetos[indice]?.length) return;
    setDescargando(indice);
    setError("");
    try {
      await document.fonts.ready;
      await Promise.all(
        Array.from(plantilla.querySelectorAll("img")).map((imagen) => imagen.decode().catch(() => undefined))
      );
      const { toPng } = await import("html-to-image");
      // La plantilla ya mide 1080 × 1350: se captura a tamaño real, sin escalar la tarjeta de pantalla.
      const png = await toPng(plantilla, { cacheBust: true, pixelRatio: 1, width: 1080, height: 1350 });
      await guardarArchivo(
        png,
        `${nombreArchivo(nombreLiga) || "liga"}-${temporada}-${nombreArchivo(QUINTETOS[indice].titulo)}.png`,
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
            Los 3 mejores quintetos
          </h2>
        </div>
        <p className="mx-auto mt-3 max-w-3xl text-sm font-semibold text-tenue sm:text-base">
          {fase} {temporada} · Los 15 jugadores con mejor valoración por partido.
        </p>
        <p className="mx-auto mt-1 max-w-3xl text-xs text-tenue sm:text-sm">
          Valoración = puntos + rebotes + asistencias por partido. Cuentan los jugadores que jugaron al menos el 60% de
          los partidos de su equipo.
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
        <div className="grid items-start gap-6 lg:grid-cols-3">
          {quintetos.map((grupo, indice) => {
            if (grupo.length === 0) return null;
            const { titulo, acento, suave } = QUINTETOS[indice];
            return (
              <div key={titulo} className="mx-auto w-full max-w-md">
                {/* Tarjeta en pantalla: se adapta al contenido (nada se corta ni se encima). */}
                <article
                  className="overflow-hidden rounded-3xl border border-white/15 text-white shadow-xl"
                  style={{ background: `linear-gradient(160deg, #132b50 0%, #0b1a36 100%)` }}
                  aria-labelledby={`quinteto-${indice}`}
                >
                  <header className="px-5 pb-4 pt-5" style={{ background: suave }}>
                    <p className="text-xs font-bold text-white/70">
                      {nombreLiga} · {fase} {temporada}
                    </p>
                    <h3 id={`quinteto-${indice}`} className="mt-1 text-3xl font-black leading-none" style={{ color: acento }}>
                      {titulo}
                    </h3>
                    <p className="mt-1 text-xs font-semibold text-white/60">
                      Puestos {grupo[0].puesto}–{grupo[grupo.length - 1].puesto} del ranking
                    </p>
                  </header>
                  <ol className="divide-y divide-white/10">
                    {grupo.map((jugador) => (
                      <li key={jugador.id} className="flex items-center gap-3 px-4 py-3">
                        <span className="w-6 shrink-0 text-center text-lg font-black" style={{ color: acento }}>
                          {jugador.puesto}
                        </span>
                        <Foto jugador={jugador} tamano={48} borde={acento} />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-black leading-snug [overflow-wrap:anywhere]">{jugador.nombre}</p>
                          <p className="mt-0.5 text-xs text-white/65">
                            {jugador.equipo ?? "Sin equipo"} · {jugador.partidosJugados} de {jugador.juegosEquipo} partidos
                          </p>
                          <p className="mt-1 text-xs font-semibold text-white/80">
                            {jugador.ppg.toFixed(1)} pts · {jugador.rpg.toFixed(1)} reb · {jugador.apg.toFixed(1)} ast
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-2xl font-black leading-none" style={{ color: acento }}>
                            {jugador.valoracion.toFixed(1)}
                          </p>
                          <p className="mt-1 text-[11px] font-bold text-white/60">VAL</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </article>

                <button
                  type="button"
                  onClick={() => void descargarQuinteto(indice)}
                  disabled={descargando !== null}
                  className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-liga px-4 py-3 text-sm font-black text-liga-texto transition hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
                >
                  <Download size={17} aria-hidden="true" />
                  {descargando === indice ? "Generando imagen…" : `Descargar ${titulo} (1080 × 1350)`}
                </button>

                {/* Plantilla para Instagram, a tamaño real y fuera de la vista. */}
                <div aria-hidden="true" className="pointer-events-none fixed left-[-10000px] top-0">
                  <div
                    ref={(elemento) => {
                      plantillasRef.current[indice] = elemento;
                    }}
                    className="flex flex-col text-white"
                    style={{
                      width: 1080,
                      height: 1350,
                      padding: "72px 72px 56px",
                      background: `radial-gradient(circle at 100% 0%, ${suave}, transparent 45%), linear-gradient(160deg, #132b50 0%, #08152c 100%)`,
                      fontFamily: "inherit",
                    }}
                  >
                    <p style={{ fontSize: 30, fontWeight: 800, color: "rgba(255,255,255,0.75)" }}>
                      {nombreLiga} · {fase} {temporada}
                    </p>
                    <p style={{ fontSize: 96, fontWeight: 900, lineHeight: 1, marginTop: 12, color: acento }}>{titulo}</p>
                    <p style={{ fontSize: 26, fontWeight: 600, marginTop: 14, color: "rgba(255,255,255,0.6)" }}>
                      Puestos {grupo[0].puesto}–{grupo[grupo.length - 1].puesto} · Valoración por partido
                    </p>
                    <div style={{ display: "flex", flexDirection: "column", gap: 18, marginTop: 44, flex: 1 }}>
                      {grupo.map((jugador) => (
                        <div
                          key={jugador.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 26,
                            padding: "18px 26px",
                            borderRadius: 28,
                            background: "rgba(255,255,255,0.07)",
                            border: "1px solid rgba(255,255,255,0.12)",
                          }}
                        >
                          <span style={{ width: 52, textAlign: "center", fontSize: 48, fontWeight: 900, color: acento }}>
                            {jugador.puesto}
                          </span>
                          <Foto jugador={jugador} tamano={118} borde={acento} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <p style={{ fontSize: 38, fontWeight: 900, lineHeight: 1.1 }}>{jugador.nombre}</p>
                            <p style={{ fontSize: 26, marginTop: 6, color: "rgba(255,255,255,0.7)" }}>
                              {jugador.equipo ?? "Sin equipo"} · {jugador.ppg.toFixed(1)} pts · {jugador.rpg.toFixed(1)} reb ·{" "}
                              {jugador.apg.toFixed(1)} ast
                            </p>
                          </div>
                          <div style={{ textAlign: "right" }}>
                            <p style={{ fontSize: 64, fontWeight: 900, lineHeight: 1, color: acento }}>
                              {jugador.valoracion.toFixed(1)}
                            </p>
                            <p style={{ fontSize: 22, fontWeight: 800, color: "rgba(255,255,255,0.6)", marginTop: 4 }}>VAL</p>
                          </div>
                        </div>
                      ))}
                    </div>
                    <p style={{ fontSize: 22, fontWeight: 600, textAlign: "center", color: "rgba(255,255,255,0.55)", marginTop: 28 }}>
                      Valoración = puntos + rebotes + asistencias por partido · mínimo 60% de los partidos del equipo
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

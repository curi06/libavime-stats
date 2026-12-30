import Image from "next/image";
import Link from "next/link";
import { CircleDot, ClipboardList, MapPin, Trophy } from "lucide-react";
import Navbar from "@/app/components/Navbar";
import { supabase } from "@/lib/supabase";
import { notFound } from "next/navigation";
import { obtenerLiga } from "@/lib/liga-servidor";
import { LOGO_POR_DEFECTO, logoLiga, nombreCortoLiga, rutaLiga, temporadaLiga, type EquipoLiga, idTemporada, resolverTemporada, temporadaActivaDe } from "@/lib/liga";
import { traerTodo } from "@/lib/paginar";
export const dynamic = "force-dynamic";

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
  fase: "serie_regular" | "finales" | null;
};

function normalizar(valor: string | null | undefined) {
  return String(valor ?? "").trim().toLowerCase();
}

function obtenerEquipo(equipos: EquipoLiga[], nombre: string | null | undefined) {
  return equipos.find(
    (equipo) => normalizar(equipo.nombre) === normalizar(nombre)
  );
}

export const metadata = { title: "Resultados" };

export default async function ResultadosPage({
  params,
  searchParams,
}: {
  params: Promise<{ liga: string }>;
  searchParams: Promise<{ temporada?: string }>;
}) {
  const { liga: slugLiga } = await params;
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
  const { data, error } = await traerTodo((desde, hasta) => supabase
    .from("partidos")
    .select(
      "id, equipo_local, equipo_visitante, fecha, hora, cancha, puntos_local, puntos_visitante, estado, fase"
    )
      .eq("temporada_id", temporadaId)
      .eq("liga_id", liga.id)
    .eq("estado", "Finalizado")
    .order("fecha", { ascending: false })
    .order("hora", { ascending: false })
    .order("id")
    .range(desde, hasta));

  if (error) {
    console.error("Error cargando resultados:", error);
  }

  const partidos = (data ?? []) as Partido[];

  const partidosFinales = partidos.filter((partido) => partido.fase === "finales");
  const finalistas = Array.from(
    new Set(partidosFinales.flatMap((p) => [p.equipo_local, p.equipo_visitante]).filter(Boolean))
  ).join(" vs. ");
  const partidosSerieRegular = partidos.filter((partido) => partido.fase === "serie_regular" || !partido.fase);

  const renderPartidos = (lista: Partido[]) => (
    lista.length === 0 ? (
      <div className="rounded-xl border border-linea bg-superficie p-8 text-center">
        <p className="font-bold text-tenue">Todavía no hay resultados registrados en esta fase.</p>
      </div>
    ) : (
      <section className="space-y-5">
        {lista.map((partido) => {
          const equipoLocal = obtenerEquipo(equipos, partido.equipo_local);
          const equipoVisitante = obtenerEquipo(equipos, partido.equipo_visitante);
          const local = partido.puntos_local === null ? 0 : Number(partido.puntos_local);
          const visitante = partido.puntos_visitante === null ? 0 : Number(partido.puntos_visitante);
          return (
            <Link key={partido.id} href={ruta(`/resultados/${partido.id}`)} className="block rounded-xl border border-arena-linea bg-arena p-5 text-white transition hover:bg-arena-2 md:p-7">
              <div className="flex flex-col items-center gap-5 md:flex-row md:justify-between">
                <div className="flex w-full items-center justify-center gap-4 md:w-5/12 md:justify-end">
                  <div className="text-center md:text-right"><p className="text-lg font-black md:text-xl">{partido.equipo_local}</p><p className={`mt-1 font-marcador text-6xl font-black ${local > visitante ? "text-liga-2" : "text-white"}`}>{local}</p></div>
                  <Image src={equipoLocal?.logo || LOGO_POR_DEFECTO} unoptimized alt={partido.equipo_local || "Equipo local"} width={90} height={90} className="h-20 w-20 object-contain md:h-24 md:w-24" />
                </div>
                <div className="flex flex-col items-center">
                  <span className={`rounded-full px-4 py-2 text-xs font-black ${partido.fase === "finales" ? "bg-liga-2 text-liga-2-texto" : "bg-white/15 text-white"}`}>{partido.fase === "finales" ? "FINAL" : "SERIE REGULAR"}</span>
                  <span className="mt-2 text-xs font-bold text-arena-tenue">{partido.fecha}{partido.hora ? ` · ${partido.hora}` : ""}</span>
                </div>
                <div className="flex w-full items-center justify-center gap-4 md:w-5/12 md:justify-start">
                  <Image src={equipoVisitante?.logo || LOGO_POR_DEFECTO} unoptimized alt={partido.equipo_visitante || "Equipo visitante"} width={90} height={90} className="h-20 w-20 object-contain md:h-24 md:w-24" />
                  <div className="text-center md:text-left"><p className="text-lg font-black md:text-xl">{partido.equipo_visitante}</p><p className={`mt-1 font-marcador text-6xl font-black ${visitante > local ? "text-liga-2" : "text-white"}`}>{visitante}</p></div>
                </div>
              </div>
              <div className="mt-5 border-t border-arena-linea pt-4 text-center text-sm font-bold text-arena-tenue"><span className="inline-flex items-center gap-1.5">{partido.cancha ? <><MapPin size={16} aria-hidden="true" className="inline-block shrink-0" /> {partido.cancha}</> : <><CircleDot size={16} aria-hidden="true" className="inline-block shrink-0" /> {nombreLiga} {temporada}</>}</span> · Ver boxscore →</div>
            </Link>
          );
        })}
      </section>
    )
  );

  return (
    <>
      <Navbar />

      <header className="bg-arena text-white">
        <div className="px-4 py-10 text-center md:py-14">
          <p className="text-sm font-black uppercase tracking-[0.25em] text-arena-tenue">
            {nombreLiga} {temporada}
          </p>
          <h1 className="mt-2 font-marcador font-black uppercase leading-none" style={{ fontSize: "clamp(2.5rem, 8vw, 4.5rem)" }}>
            Resultados
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-arena-tenue">
            Resultados oficiales de los partidos finalizados.
          </p>
        </div>
        <div className="h-1 w-full bg-liga-2" />
      </header>

      <main className="min-h-screen bg-fondo px-4 pb-16 pt-8 md:px-8">
        <div className="mx-auto max-w-6xl">

          <section className="mb-12">
            <div className="mb-5 text-center">
              <p className="text-xs font-black uppercase tracking-[0.25em] text-tenue">{finalistas}</p>
              <h2 className="mt-1 inline-flex items-center gap-2 text-xl font-extrabold text-tinta md:text-2xl"><Trophy size={22} aria-hidden="true" className="inline-block shrink-0 text-liga-2" /> RESULTADOS DE LAS FINALES</h2>
              <p className="mt-2 text-sm text-tenue">Marcadores de la serie final, separados de la temporada regular.</p>
            </div>
            {renderPartidos(partidosFinales)}
          </section>
          <section>
            <div className="mb-5 text-center">
              <h2 className="inline-flex items-center gap-2 text-xl font-extrabold text-tinta md:text-2xl"><ClipboardList size={22} aria-hidden="true" className="inline-block shrink-0 text-liga-2" /> RESULTADOS DE LA SERIE REGULAR</h2>
              <p className="mt-2 text-sm text-tenue">Historial de los partidos de la fase regular.</p>
            </div>
            {renderPartidos(partidosSerieRegular)}
          </section>

          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link
              href={ruta("/clasificacion")}
              className="inline-flex items-center gap-2 rounded-xl bg-liga px-6 py-3 font-black text-liga-texto hover:opacity-90"
            >
              <Trophy size={16} aria-hidden="true" className="inline-block shrink-0" /> Ver clasificación
            </Link>

            <Link
              href={ruta("/")}
              className="rounded-xl border border-linea-fuerte bg-superficie px-6 py-3 font-black text-tinta hover:bg-fondo"
            >
              ← Inicio
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}

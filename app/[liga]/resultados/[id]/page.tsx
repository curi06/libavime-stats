import { headers } from "next/headers";
import CompartirResultado from "@/app/components/CompartirResultado";
import { textoResultado } from "@/lib/compartir";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { CalendarDays, Clock, MapPin, Trophy } from "lucide-react";
import Navbar from "@/app/components/Navbar";
import { supabase } from "@/lib/supabase";
import { notFound } from "next/navigation";
import { obtenerLiga } from "@/lib/liga-servidor";
import { LOGO_POR_DEFECTO, logoLiga, nombreCortoLiga, rutaLiga, esTemporadaAnterior, temporadaLiga, type EquipoLiga } from "@/lib/liga";
import { imagenCompartirLiga } from "@/lib/dominio";
import { SITIO } from "@/lib/sitio";
import { traerTodo } from "@/lib/paginar";
import { equipoDelPartido, jugoConEquipo } from "@/lib/equipo-partido";
import { cargarEquiposDeTemporada, plantillaDeTemporada } from "@/lib/equipo-temporada";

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
};

type Jugador = {
  id: number;
  nombre: string;
  slug: string;
  numero: number | null;
  posicion: string | null;
  equipo: string | null;
  foto: string | null;
};

type Estadistica = {
  jugador_id: number;
  partido_id: number;
  puntos: number | null;
  rebotes: number | null;
  asistencias: number | null;
  faltas: number | null;
  tiros_encestados: number | null;
  tiros_fallados: number | null;
  estado: string | null;
  equipo: string | null;
};

function normalizar(valor: string | null | undefined) {
  return String(valor ?? "").trim().toLowerCase();
}

function obtenerEquipo(equipos: EquipoLiga[], nombre: string | null | undefined) {
  return equipos.find(
    (equipo) =>
      normalizar(equipo.nombre) === normalizar(nombre)
  );
}

function obtenerFoto(foto: string | null) {
  if (
    foto &&
    (
      foto.startsWith("/") ||
      foto.startsWith("http://") ||
      foto.startsWith("https://")
    )
  ) {
    return foto;
  }

  return LOGO_POR_DEFECTO;
}


export async function generateMetadata({
  params,
}: {
  params: Promise<{ liga: string; id: string }>;
}): Promise<Metadata> {
  const { liga: slugLiga, id } = await params;
  const datos = await obtenerLiga(slugLiga);
  if (!datos || !/^\d+$/.test(id)) return {};
  const { data: p } = await supabase
    .from("partidos")
    .select("equipo_local, equipo_visitante, puntos_local, puntos_visitante, estado, fecha")
    .eq("id", id)
    .eq("liga_id", datos.liga.id)
    .maybeSingle();
  if (!p) return {};
  const finalizado = String(p.estado ?? "").toLowerCase() === "finalizado";
  const titulo = finalizado
    ? `${p.equipo_local} ${p.puntos_local} - ${p.puntos_visitante} ${p.equipo_visitante}`
    : `${p.equipo_local} vs ${p.equipo_visitante}`;
  return metadatosCompartir(
    titulo,
    nombreCortoLiga(datos.liga),
    finalizado ? `Box score del partido del ${p.fecha}.` : `Partido programado para el ${p.fecha}.`,
    datos.liga.slug
  );
}

/** Metadatos para compartir: título con la liga y descripción propia. */
function metadatosCompartir(titulo: string, ligaNombre: string, descripcion: string, slugLiga: string): Metadata {
  const completo = `${titulo} · ${ligaNombre}`;
  // Al definir openGraph aquí se pierde la imagen del layout: se agrega la de la liga.
  const imagen = imagenCompartirLiga(slugLiga);
  return {
    title: { absolute: completo },
    description: descripcion,
    openGraph: { title: completo, description: descripcion, siteName: "5Pro Sport", locale: "es_DO", type: "website", images: [imagen] },
    twitter: { card: "summary_large_image", title: completo, description: descripcion, images: [imagen] },
  };
}


export default async function PartidoPage({
  params,
}: {
  params: Promise<{ liga: string; id: string }>;
}) {
  const { id, liga: slugLiga } = await params;
  const datosLiga = await obtenerLiga(slugLiga);
  if (!datosLiga) notFound();
  const { liga, equipos } = datosLiga;
  // Si el partido es de una temporada anterior, los enlaces siguen en ella.
  let temporadaAnterior: number | null = null;
  const ruta = (r: string) => rutaLiga(liga.slug, r, temporadaAnterior);
  const nombreLiga = nombreCortoLiga(liga);
  const temporada = temporadaLiga(liga);
  void ruta; void nombreLiga; void temporada; void equipos;
  const partidoId = Number(id);

  const [
    {
      data: partidoData,
      error: partidoError,
    },
    {
      data: jugadoresData,
      error: jugadoresError,
    },
    {
      data: estadisticasData,
      error: estadisticasError,
    },
  ] = await Promise.all([
    supabase
      .from("partidos")
      .select(
        "id, equipo_local, equipo_visitante, fecha, hora, cancha, puntos_local, puntos_visitante, estado, temporada_id"
      )
      .eq("liga_id", liga.id)
      .eq("id", partidoId)
      .maybeSingle(),

    traerTodo((desde, hasta) => supabase
      .from("jugadores")
      .select(
        "id, nombre, slug, numero, posicion, equipo, foto"
      )
      .eq("liga_id", liga.id)
      .order("id")
      .range(desde, hasta)),

    supabase
      .from("estadisticas_partido")
      .select(
        "jugador_id, partido_id, puntos, rebotes, asistencias, faltas, tiros_encestados, tiros_fallados, estado, equipo"
      )
      .eq("liga_id", liga.id)
      .eq("partido_id", partidoId),
  ]);

  if (partidoError) {
    console.error(
      "Error cargando partido:",
      partidoError
    );
  }

  if (jugadoresError) {
    console.error(
      "Error cargando jugadores:",
      jugadoresError
    );
  }

  if (estadisticasError) {
    console.error(
      "Error cargando boxscore:",
      estadisticasError
    );
  }

  const partido = partidoData as Partido | null;
  const cabeceras = await headers();
  const hostSitio = cabeceras.get("host") ?? new URL(SITIO).host;
  const protocoloSitio =
    cabeceras.get("x-forwarded-proto") ?? (hostSitio.startsWith("localhost") ? "http" : "https");
  const origenSitio = `${protocoloSitio}://${hostSitio}`;

  if (!partido) {
    return (
      <>
        <Navbar />

        <main className="min-h-screen bg-fondo px-4 pt-12">
          <div className="mx-auto max-w-xl rounded-xl border border-linea bg-superficie p-10 text-center">
            <h1 className="text-3xl font-black text-tinta">
              Partido no encontrado
            </h1>

            <p className="mt-3 text-tenue">
              No pudimos encontrar el partido solicitado.
            </p>

            <Link
              href={ruta("/resultados")}
              className="mt-7 inline-block rounded-xl bg-liga px-6 py-3 font-black text-liga-texto"
            >
              ← Volver a resultados
            </Link>
          </div>
        </main>
      </>
    );
  }

  const localEquipo = obtenerEquipo(equipos, partido.equipo_local);
  const visitanteEquipo = obtenerEquipo(equipos, partido.equipo_visitante);
  const temporadaPartido = Number(partidoData?.temporada_id) || null;
  if (esTemporadaAnterior(datosLiga.temporadas, temporadaPartido)) temporadaAnterior = temporadaPartido;
  // Temporada anterior: quien hoy está en estos equipos pero entonces no, no aparece.
  const { equipos: equiposTemporada, error: errorTemporada } = temporadaAnterior
    ? await cargarEquiposDeTemporada(liga.id, temporadaAnterior)
    : { equipos: null, error: null };
  if (errorTemporada) console.error("Error cargando los equipos de la temporada:", errorTemporada);
  const jugadores = plantillaDeTemporada((jugadoresData ?? []) as Jugador[], equiposTemporada);
  const estadisticas = (estadisticasData ?? []) as Estadistica[];
  const statsMap = new Map<number, Estadistica>();
  estadisticas.forEach((stat) => statsMap.set(Number(stat.jugador_id), stat));

  const construirRoster = (nombreEquipo: string | null) =>
    jugadores
      // Por el equipo de ese partido, no por el actual.
      .filter((jugador) => jugoConEquipo(statsMap.get(Number(jugador.id)), jugador.equipo, nombreEquipo))
      .map((jugador) => {
        const stat = statsMap.get(Number(jugador.id));
        const encestados = Number(stat?.tiros_encestados) || 0;
        const fallados = Number(stat?.tiros_fallados) || 0;
        return {
          ...jugador,
          equipo: equipoDelPartido(stat, jugador.equipo),
          // Sin fila en el partido o marcado "no jugó"/"lesionado": no suma.
          jugo: Boolean(stat) && stat?.estado !== "no_jugo" && stat?.estado !== "lesionado",
          estado: stat?.estado ?? null,
          puntos: Number(stat?.puntos) || 0,
          rebotes: Number(stat?.rebotes) || 0,
          asistencias: Number(stat?.asistencias) || 0,
          faltas: Number(stat?.faltas) || 0,
          encestados,
          intentos: encestados + fallados,
        };
      })
      .sort(
        (a, b) =>
          Number(b.jugo) - Number(a.jugo) ||
          b.puntos - a.puntos ||
          b.rebotes - a.rebotes ||
          b.asistencias - a.asistencias ||
          a.nombre.localeCompare(b.nombre)
      );

  type Fila = ReturnType<typeof construirRoster>[number];
  const localJugadores = construirRoster(partido.equipo_local);
  const visitanteJugadores = construirRoster(partido.equipo_visitante);

  const total = (lista: Fila[]) => {
    const jugaron = lista.filter((j) => j.jugo);
    const suma = (campo: "puntos" | "rebotes" | "asistencias" | "faltas" | "encestados" | "intentos") =>
      jugaron.reduce((s, j) => s + j[campo], 0);
    return {
      puntos: suma("puntos"),
      rebotes: suma("rebotes"),
      asistencias: suma("asistencias"),
      faltas: suma("faltas"),
      encestados: suma("encestados"),
      intentos: suma("intentos"),
    };
  };
  const localTotal = total(localJugadores);
  const visitanteTotal = total(visitanteJugadores);
  const marcadorLocal = partido.puntos_local ?? localTotal.puntos;
  const marcadorVisitante = partido.puntos_visitante ?? visitanteTotal.puntos;
  const finalizado = String(partido.estado ?? "").toLowerCase() === "finalizado";
  const ganador = !finalizado || marcadorLocal === marcadorVisitante ? null : marcadorLocal > marcadorVisitante ? "local" : "visitante";

  // Los partidos anotados antes de la planilla nueva no tienen tiros ni faltas:
  // en ellos se ocultan esas columnas en vez de mostrar ceros.
  const conTiros = localTotal.intentos + visitanteTotal.intentos > 0;
  const conFaltas = localTotal.faltas + visitanteTotal.faltas > 0;

  const porcentaje = (encestados: number, intentos: number) =>
    intentos > 0 ? `${Math.round((encestados / intentos) * 100)}%` : "—";

  // Figuras del partido (entre quienes jugaron).
  const todos = [...localJugadores, ...visitanteJugadores].filter((j) => j.jugo);
  const mejor = (campo: "puntos" | "rebotes" | "asistencias") =>
    todos.reduce<Fila | null>((m, j) => (j[campo] > 0 && (!m || j[campo] > m[campo]) ? j : m), null);
  const figuras = [
    { titulo: "Máximo anotador", jugador: mejor("puntos"), campo: "puntos" as const, unidad: "PTS" },
    { titulo: "Máximo reboteador", jugador: mejor("rebotes"), campo: "rebotes" as const, unidad: "REB" },
    { titulo: "Máximo asistidor", jugador: mejor("asistencias"), campo: "asistencias" as const, unidad: "AST" },
  ].filter((f) => f.jugador);

  const comparativa = [
    { texto: "Puntos", local: localTotal.puntos, visita: visitanteTotal.puntos },
    ...(conTiros
      ? [
          {
            texto: "Tiros de campo",
            local: localTotal.encestados,
            visita: visitanteTotal.encestados,
            detalleLocal: `${localTotal.encestados}/${localTotal.intentos}`,
            detalleVisita: `${visitanteTotal.encestados}/${visitanteTotal.intentos}`,
          },
          {
            texto: "% de tiros",
            local: localTotal.intentos ? (localTotal.encestados / localTotal.intentos) * 100 : 0,
            visita: visitanteTotal.intentos ? (visitanteTotal.encestados / visitanteTotal.intentos) * 100 : 0,
            detalleLocal: porcentaje(localTotal.encestados, localTotal.intentos),
            detalleVisita: porcentaje(visitanteTotal.encestados, visitanteTotal.intentos),
          },
        ]
      : []),
    { texto: "Rebotes", local: localTotal.rebotes, visita: visitanteTotal.rebotes },
    { texto: "Asistencias", local: localTotal.asistencias, visita: visitanteTotal.asistencias },
    // En faltas, gana quien tiene MENOS.
    ...(conFaltas ? [{ texto: "Faltas", local: localTotal.faltas, visita: visitanteTotal.faltas, menosEsMejor: true }] : []),
  ] as { texto: string; local: number; visita: number; detalleLocal?: string; detalleVisita?: string; menosEsMejor?: boolean }[];

  const celda = "px-2 py-2.5 text-right tabular-nums";
  const tarjeta = (
    nombre: string | null,
    equipo: typeof localEquipo,
    marcador: number,
    gano: boolean,
    resumen: ReturnType<typeof total>,
    lista: Fila[]
  ) => (
    <section className="overflow-hidden rounded-xl border border-linea bg-superficie">
      <div className="flex items-center gap-3 bg-arena p-4 text-white md:p-5">
        {equipo?.logo ? (
          <Image src={equipo.logo} unoptimized alt={nombre ?? "Equipo"} width={64} height={64} className="h-14 w-14 shrink-0 object-contain md:h-16 md:w-16" />
        ) : null}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xl font-black md:text-2xl">{nombre}</h2>
          <p className="text-xs font-bold text-arena-tenue">
            {gano ? <><Trophy size={16} aria-hidden="true" className="inline-block shrink-0" /> GANADOR · </> : ""}BOX SCORE
          </p>
        </div>
        <p className={`shrink-0 font-marcador text-5xl font-black tabular-nums md:text-6xl ${gano ? "text-liga-2" : ""}`}>{marcador}</p>
      </div>

      <div className="overflow-x-auto">
        {/* Ancho mínimo según las columnas: en el celular se desplaza de lado con el nombre fijo. */}
        <table className="w-full text-sm" style={{ minWidth: 170 + (3 + (conTiros ? 2 : 0) + (conFaltas ? 1 : 0)) * 46 }}>
          <thead>
            <tr className="text-xs font-semibold text-tenue border-b border-linea-fuerte">
              <th scope="col" className="sticky left-0 z-10 bg-superficie px-3 py-2.5 text-left">Jugador</th>
              <th scope="col" className={celda}>PTS</th>
              {conTiros && <th scope="col" className={celda}>TC</th>}
              {conTiros && <th scope="col" className={celda}>TC%</th>}
              <th scope="col" className={celda}>REB</th>
              <th scope="col" className={celda}>AST</th>
              {conFaltas && <th scope="col" className={celda}>F</th>}
            </tr>
          </thead>
          <tbody>
            {lista.map((jugador) => (
              <tr key={jugador.id} className={`border-b border-linea last:border-0 ${jugador.jugo ? "hover:bg-fondo" : "text-tenue"}`}>
                <td className="sticky left-0 z-10 bg-superficie px-3 py-2">
                  <Link href={ruta(`/jugadores/${jugador.slug}`)} className="flex items-center gap-2.5 font-black text-tinta hover:text-liga">
                    <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full border-2 border-liga bg-superficie">
                      <Image
                        src={obtenerFoto(jugador.foto)}
                        unoptimized
                        alt={jugador.nombre}
                        fill
                        sizes="36px"
                        className="object-cover"
                        style={{ transform: "scale(1.35)", objectPosition: "50% 42%" }}
                      />
                    </div>
                    <span className="min-w-0">
                      <span className={`block max-w-[150px] truncate md:max-w-none ${jugador.jugo ? "" : "text-tenue"}`}>
                        {jugador.numero != null && <span className="mr-1 text-tenue">#{jugador.numero}</span>}
                        {jugador.nombre}
                      </span>
                      {!jugador.jugo && (
                        <span className="text-xs font-bold text-tenue">
                          {jugador.estado === "lesionado" ? "Lesionado" : "No jugó"}
                        </span>
                      )}
                      {jugador.jugo && jugador.faltas >= 5 && (
                        <span className="text-xs font-bold text-error">Eliminado por faltas</span>
                      )}
                    </span>
                  </Link>
                </td>
                {jugador.jugo ? (
                  <>
                    <td className={`${celda} text-base font-black text-red-700`}>{jugador.puntos}</td>
                    {conTiros && (
                      <td className={`${celda} font-bold`}>
                        {jugador.encestados}/{jugador.intentos}
                      </td>
                    )}
                    {conTiros && <td className={`${celda} font-bold text-tenue`}>{porcentaje(jugador.encestados, jugador.intentos)}</td>}
                    <td className={`${celda} font-bold`}>{jugador.rebotes}</td>
                    <td className={`${celda} font-bold`}>{jugador.asistencias}</td>
                    {conFaltas && (
                      <td className={`${celda} font-bold ${jugador.faltas >= 5 ? "text-red-600" : jugador.faltas >= 4 ? "text-amber-600" : ""}`}>
                        {jugador.faltas}
                      </td>
                    )}
                  </>
                ) : (
                  <td colSpan={4 + (conTiros ? 2 : 0) + (conFaltas ? 1 : 0)} className="px-2 py-2.5 text-center text-xs font-bold">
                    —
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-liga font-black text-liga-texto">
              <td className="sticky left-0 z-10 bg-liga px-3 py-3 text-right">TOTAL</td>
              <td className={`${celda} text-lg`}>{marcador}</td>
              {conTiros && (
                <td className={celda}>
                  {resumen.encestados}/{resumen.intentos}
                </td>
              )}
              {conTiros && <td className={celda}>{porcentaje(resumen.encestados, resumen.intentos)}</td>}
              <td className={celda}>{resumen.rebotes}</td>
              <td className={celda}>{resumen.asistencias}</td>
              {conFaltas && <td className={celda}>{resumen.faltas}</td>}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );

  return (
    <>
      <Navbar />

      <main className="min-h-screen bg-fondo px-4 pb-16 pt-6 md:px-8">
        <div className="mx-auto max-w-7xl">
          {/* Marcador */}
          <div className="mb-6 overflow-hidden rounded-xl border-b-4 border-liga-2 bg-arena px-4 py-6 text-white md:p-10">
            <p className="text-center text-xs font-black uppercase tracking-[0.25em] text-arena-tenue">
              {nombreLiga} · Box score oficial
            </p>
            <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 md:gap-8">
              {[
                { nombre: partido.equipo_local, equipo: localEquipo, gano: ganador === "local" },
                null,
                { nombre: partido.equipo_visitante, equipo: visitanteEquipo, gano: ganador === "visitante" },
              ].map((lado, i) =>
                lado ? (
                  <div key={i} className="min-w-0 text-center">
                    {lado.equipo?.logo ? (
                      <Image
                        src={lado.equipo.logo}
                        unoptimized
                        alt={lado.nombre ?? "Equipo"}
                        width={110}
                        height={110}
                        className="mx-auto h-12 w-12 object-contain sm:h-16 sm:w-16 md:h-28 md:w-28"
                      />
                    ) : null}
                    <h1 className="mt-2 text-sm font-black leading-tight sm:text-xl md:text-3xl">{lado.nombre}</h1>
                    {lado.gano && <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-black text-liga-2"><Trophy size={14} aria-hidden="true" className="inline-block shrink-0" /> GANADOR</p>}
                  </div>
                ) : (
                  <div key={i} className="text-center">
                    <p className="text-sm font-black text-arena-tenue">{finalizado ? "FINAL" : "EN JUEGO"}</p>
                    <p className="mt-1 whitespace-nowrap font-marcador text-4xl font-black tabular-nums sm:text-6xl md:text-8xl">
                      <span className={ganador === "local" ? "text-liga-2" : ""}>{marcadorLocal}</span>
                      <span className="text-3xl text-arena-tenue md:text-5xl"> - </span>
                      <span className={ganador === "visitante" ? "text-liga-2" : ""}>{marcadorVisitante}</span>
                    </p>
                  </div>
                )
              )}
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-2 text-sm font-bold text-arena-tenue">
              {partido.fecha ? <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2"><CalendarDays size={16} aria-hidden="true" className="inline-block shrink-0" /> {partido.fecha}</span> : null}
              {partido.hora ? <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2"><Clock size={16} aria-hidden="true" className="inline-block shrink-0" /> {partido.hora}</span> : null}
              {partido.cancha ? <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2"><MapPin size={16} aria-hidden="true" className="inline-block shrink-0" /> {partido.cancha}</span> : null}
            </div>
          </div>

          {finalizado && (
            <div className="mb-6">
              <CompartirResultado
                titulo={`${partido.equipo_local} vs ${partido.equipo_visitante}`}
                texto={textoResultado({
                  liga: nombreLiga,
                  local: partido.equipo_local ?? "",
                  visitante: partido.equipo_visitante ?? "",
                  puntosLocal: Number(marcadorLocal),
                  puntosVisitante: Number(marcadorVisitante),
                  fecha: partido.fecha,
                  lideres: [
                    localJugadores[0]?.jugo && { nombre: localJugadores[0].nombre, equipo: partido.equipo_local ?? "", puntos: localJugadores[0].puntos },
                    visitanteJugadores[0]?.jugo && { nombre: visitanteJugadores[0].nombre, equipo: partido.equipo_visitante ?? "", puntos: visitanteJugadores[0].puntos },
                  ].filter((l): l is { nombre: string; equipo: string; puntos: number } => Boolean(l)),
                  url: `${origenSitio}${rutaLiga(liga.slug, `/resultados/${partido.id}`)}`,
                })}
              />
            </div>
          )}

          <div className="mb-6 grid gap-4 lg:grid-cols-[3fr_2fr]">
            {/* Comparación de equipos */}
            <section className="rounded-xl border border-linea bg-superficie p-5">
              <div className="mb-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs font-black uppercase text-tenue">
                <span className="truncate">{partido.equipo_local}</span>
                <span>Comparación</span>
                <span className="truncate text-right">{partido.equipo_visitante}</span>
              </div>
              <div className="space-y-3">
                {comparativa.map((fila) => {
                  const suma = fila.local + fila.visita || 1;
                  const mejorLocal = fila.menosEsMejor ? fila.local < fila.visita : fila.local > fila.visita;
                  const mejorVisita = fila.menosEsMejor ? fila.visita < fila.local : fila.visita > fila.local;
                  return (
                    <div key={fila.texto}>
                      <div className="flex items-baseline justify-between text-sm">
                        <span className={`font-black tabular-nums ${mejorLocal ? "text-liga" : "text-tenue"}`}>
                          {fila.detalleLocal ?? fila.local}
                        </span>
                        <span className="text-xs font-bold text-tenue">{fila.texto}</span>
                        <span className={`font-black tabular-nums ${mejorVisita ? "text-red-700" : "text-tenue"}`}>
                          {fila.detalleVisita ?? fila.visita}
                        </span>
                      </div>
                      <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-fondo">
                        <div className="bg-liga" style={{ width: `${(fila.local / suma) * 100}%` }} />
                        <div className="ml-auto bg-red-600" style={{ width: `${(fila.visita / suma) * 100}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
              {(!conTiros || !conFaltas) && (
                <p className="mt-4 text-xs text-tenue">
                  {!conTiros && !conFaltas
                    ? "Este partido se anotó sin tiros de campo ni faltas."
                    : !conTiros
                      ? "Este partido se anotó sin tiros de campo."
                      : "Este partido se anotó sin faltas."}
                </p>
              )}
            </section>

            {/* Figuras del partido */}
            <section className="rounded-xl border border-linea bg-superficie p-5">
              <h2 className="text-xs font-black uppercase text-tenue">Figuras del partido</h2>
              {figuras.length === 0 ? (
                <p className="mt-3 text-sm text-tenue">Todavía no hay estadísticas.</p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {figuras.map((f) => (
                    <li key={f.titulo}>
                      <Link href={ruta(`/jugadores/${f.jugador!.slug}`)} className="flex items-center gap-3 hover:text-liga">
                        <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full border-2 border-liga bg-superficie">
                          <Image
                            src={obtenerFoto(f.jugador!.foto)}
                            unoptimized
                            alt={f.jugador!.nombre}
                            fill
                            sizes="44px"
                            className="object-cover"
                            style={{ transform: "scale(1.35)", objectPosition: "50% 42%" }}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold uppercase text-tenue">{f.titulo}</p>
                          <p className="truncate font-black text-tinta">{f.jugador!.nombre}</p>
                          <p className="truncate text-xs text-tenue">{f.jugador!.equipo}</p>
                        </div>
                        <p className="shrink-0 text-2xl font-black tabular-nums text-red-700">
                          {f.jugador![f.campo]} <span className="text-xs text-tenue">{f.unidad}</span>
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            {tarjeta(partido.equipo_local, localEquipo, Number(marcadorLocal), ganador === "local", localTotal, localJugadores)}
            {tarjeta(partido.equipo_visitante, visitanteEquipo, Number(marcadorVisitante), ganador === "visitante", visitanteTotal, visitanteJugadores)}
          </div>

          <div className="mt-8 text-center">
            <Link href={ruta("/resultados")} className="inline-flex rounded-xl bg-liga px-6 py-3 font-black text-liga-texto shadow hover:brightness-110">
              ← Volver a resultados
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}

import type { Metadata } from "next";
import { supabase } from "@/lib/supabase";
import { notFound } from "next/navigation";
import { obtenerLiga } from "@/lib/liga-servidor";
import { LIGA_HISTORICA, LOGO_POR_DEFECTO, logoLiga, nombreCortoLiga, rutaLiga, temporadaLiga, type EquipoLiga, idTemporada, resolverTemporada, temporadaActivaDe } from "@/lib/liga";
import Navbar from "@/app/components/Navbar";
import Image from "next/image";
import Link from "next/link";

type Jugador = {
  id: number;
  slug: string | null;
  nombre: string;
  numero: number | null;
  posicion: string | null;
  equipo: string | null;
  foto: string | null;
};

type EstadisticaPartido = {
  jugador_id: number;
  puntos: number | null;
  rebotes: number | null;
  asistencias: number | null;
  faltas: number | null;
  tiros_encestados: number | null;
  tiros_fallados: number | null;
  estado: string | null;
  partido_id: number | null;
};

type PartidoJugador = {
  id: number;
  fecha: string | null;
  equipo_local: string | null;
  equipo_visitante: string | null;
  puntos_local: number | null;
  puntos_visitante: number | null;
  estado: string | null;
};


export async function generateMetadata({
  params,
}: {
  params: Promise<{ liga: string; slug: string }>;
}): Promise<Metadata> {
  const { liga: slugLiga, slug } = await params;
  const datos = await obtenerLiga(slugLiga);
  if (!datos) return {};
  const { data } = await supabase
    .from("jugadores")
    .select("nombre, equipo")
    .eq("slug", slug)
    .eq("liga_id", datos.liga.id)
    .maybeSingle();
  return data?.nombre
    ? metadatosCompartir(data.nombre, nombreCortoLiga(datos.liga), `Estadísticas de ${data.nombre}${data.equipo ? ` (${data.equipo})` : ""}.`, datos.liga.slug)
    : {};
}

/** Metadatos para compartir: título con la liga y descripción propia. */
function metadatosCompartir(titulo: string, ligaNombre: string, descripcion: string, slugLiga: string): Metadata {
  const completo = `${titulo} · ${ligaNombre}`;
  // Al definir openGraph aquí se pierde la imagen del layout: se agrega la de la liga.
  const imagen = `/${slugLiga}/opengraph-image`;
  return {
    title: { absolute: completo },
    description: descripcion,
    openGraph: { title: completo, description: descripcion, siteName: "Quinteto Pro", locale: "es_DO", type: "website", images: [imagen] },
    twitter: { card: "summary_large_image", title: completo, description: descripcion, images: [imagen] },
  };
}


export default async function JugadorPage({
  params,
  searchParams,
}: {
  params: Promise<{ liga: string; slug: string }>;
  searchParams: Promise<{ temporada?: string }>;
}) {
  const { slug, liga: slugLiga } = await params;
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

  // BUSCAR JUGADOR
  const { data: jugador, error: jugadorError } =
    await supabase
      .from("jugadores")
      .select("*")
      .eq("liga_id", liga.id)
      .eq("slug", slug)
      .single();

  if (jugadorError || !jugador) {
    return (
      <>
        <Navbar />

        <main className="min-h-screen bg-slate-100 pt-24 p-4 md:p-10">
          <div className="max-w-4xl mx-auto bg-white rounded-3xl shadow-2xl p-10 text-center">
            <h1 className="text-3xl font-black">
              Jugador no encontrado
            </h1>

            <Link
              href={ruta("/jugadores")}
              className="inline-block mt-6 bg-blue-900 text-white px-6 py-3 rounded-xl font-bold"
            >
              Volver a jugadores
            </Link>
          </div>
        </main>
      </>
    );
  }

  // ESTADÍSTICAS DEL JUGADOR EN LA TEMPORADA, PARTIDO POR PARTIDO
  const { data: estadisticasData, error: estadisticasError } = await supabase
    .from("estadisticas_partido")
    .select("jugador_id, partido_id, puntos, rebotes, asistencias, faltas, tiros_encestados, tiros_fallados, estado")
    .eq("temporada_id", temporadaId)
    .eq("liga_id", liga.id)
    .eq("jugador_id", jugador.id);
  if (estadisticasError) console.error("Error cargando estadísticas:", estadisticasError);
  const registros = (estadisticasData ?? []) as EstadisticaPartido[];

  const idsPartidos = [...new Set(registros.map((r) => Number(r.partido_id)).filter(Boolean))];
  const { data: partidosData } = idsPartidos.length
    ? await supabase
        .from("partidos")
        .select("id, fecha, equipo_local, equipo_visitante, puntos_local, puntos_visitante, estado")
        .eq("liga_id", liga.id)
        .in("id", idsPartidos)
    : { data: [] };
  // Partidos anotados con la planilla nueva (alguien tiene tiros o faltas):
  // las faltas por partido se promedian solo sobre esos.
  const { data: registradosData } = idsPartidos.length
    ? await supabase
        .from("estadisticas_partido")
        .select("partido_id")
        .eq("liga_id", liga.id)
        .in("partido_id", idsPartidos)
        .or("faltas.gt.0,tiros_encestados.gt.0,tiros_fallados.gt.0")
    : { data: [] };
  const partidosRegistrados = new Set((registradosData ?? []).map((r) => Number(r.partido_id)));
  const partidosPorId = new Map((partidosData ?? []).map((p) => [Number(p.id), p as PartidoJugador]));

  // Mismas reglas que las estadísticas oficiales: solo partidos finalizados
  // y solo los que el jugador jugó (no "no jugó" ni "lesionado").
  const juegos = registros
    .map((r) => ({ r, partido: partidosPorId.get(Number(r.partido_id)) }))
    .filter((x): x is { r: EstadisticaPartido; partido: PartidoJugador } =>
      Boolean(x.partido) && String(x.partido!.estado ?? "").toLowerCase() === "finalizado"
    )
    .sort((a, b) => String(b.partido.fecha ?? "").localeCompare(String(a.partido.fecha ?? "")));
  const jugo = (r: EstadisticaPartido) => r.estado !== "no_jugo" && r.estado !== "lesionado";
  const jugados = juegos.filter((j) => jugo(j.r));

  const suma = (campo: "puntos" | "rebotes" | "asistencias" | "faltas" | "tiros_encestados" | "tiros_fallados") =>
    jugados.reduce((t, j) => t + (Number(j.r[campo]) || 0), 0);
  const puntosTotales = suma("puntos");
  const rebotesTotales = suma("rebotes");
  const asistenciasTotales = suma("asistencias");
  const faltasTotales = suma("faltas");
  const encestados = suma("tiros_encestados");
  const intentos = encestados + suma("tiros_fallados");
  const partidosJugados = jugados.length;
  const promedio = (total: number) => (partidosJugados > 0 ? (total / partidosJugados).toFixed(1) : "0");
  // Tiros y faltas existen desde la planilla nueva: se muestran cuando hay datos.
  const conTiros = intentos > 0;
  const conFaltas = jugados.some((j) => (Number(j.r.faltas) || 0) > 0);
  const porcentaje = (enc: number, int: number) => (int > 0 ? `${Math.round((enc / int) * 100)}%` : "—");

  // FOTO
  const foto =
    jugador.foto && (jugador.foto.startsWith("http") || jugador.foto.startsWith("/")) ? jugador.foto : LOGO_POR_DEFECTO;

  // COLOR DEL EQUIPO: LIBAVIME conserva sus colores de siempre; las demás ligas usan el de cada equipo.
  const equipoNormalizado = jugador.equipo?.trim().toLowerCase();
  const COLORES_LIBAVIME: Record<string, string> = {
    vikingos: "#6B21A8",
    gladiadores: "#15803D",
    espartanos: "#FACC15",
    titanes: "#DC2626",
  };
  const equipoDeLiga = equipos.find((e) => e.nombre.trim().toLowerCase() === equipoNormalizado);
  const colorEquipo =
    (liga.slug === LIGA_HISTORICA && equipoNormalizado ? COLORES_LIBAVIME[equipoNormalizado] : null) ||
    (equipoDeLiga?.color && /^#[0-9a-f]{6}$/i.test(equipoDeLiga.color) ? equipoDeLiga.color : null) ||
    "#1E3A8A";

  const promedios = [
    { texto: "Partidos", valor: String(partidosJugados), sigla: "PJ", fondo: "bg-slate-100", color: "text-slate-800" },
    { texto: "Puntos", valor: promedio(puntosTotales), sigla: "PPG", fondo: "bg-blue-100", color: "text-blue-900" },
    { texto: "Rebotes", valor: promedio(rebotesTotales), sigla: "RPG", fondo: "bg-green-100", color: "text-green-700" },
    { texto: "Asistencias", valor: promedio(asistenciasTotales), sigla: "APG", fondo: "bg-red-100", color: "text-red-700" },
    ...(conTiros
      ? [{ texto: "Tiros de campo", valor: porcentaje(encestados, intentos), sigla: "TC%", fondo: "bg-violet-100", color: "text-violet-800" }]
      : []),
    ...(conFaltas
      ? [{
          texto: "Faltas",
          valor: (() => {
            const n = jugados.filter((j) => partidosRegistrados.has(Number(j.partido.id))).length;
            return n ? (faltasTotales / n).toFixed(1) : "0";
          })(),
          sigla: "FPG",
          fondo: "bg-amber-100",
          color: "text-amber-700",
        }]
      : []),
  ];
  const totales = [
    { texto: "Puntos", valor: String(puntosTotales), color: "text-blue-900" },
    { texto: "Rebotes", valor: String(rebotesTotales), color: "text-green-700" },
    { texto: "Asistencias", valor: String(asistenciasTotales), color: "text-red-700" },
    ...(conTiros ? [{ texto: "Tiros de campo", valor: `${encestados}/${intentos}`, color: "text-violet-800" }] : []),
    ...(conFaltas ? [{ texto: "Faltas", valor: String(faltasTotales), color: "text-amber-700" }] : []),
  ];
  const celda = "px-2 py-2.5 text-center tabular-nums";

  return (
    <>
      <Navbar />

      <main className="min-h-screen bg-slate-100 pt-24 p-4 md:p-10 md:pt-20">
        <div className="max-w-5xl mx-auto">
          <div className="bg-white rounded-3xl shadow-2xl overflow-hidden">
            {/* ENCABEZADO */}
            <div style={{ backgroundColor: colorEquipo }} className="text-white p-8 md:p-10 text-center">
              <div className="relative mx-auto h-56 w-56 overflow-hidden rounded-full border-4 border-white bg-white shadow-2xl">
                <Image
                  src={foto}
                  alt={jugador.nombre}
                  fill
                  sizes="224px"
                  className="object-cover"
                  style={{ transform: "scale(1.45)", transformOrigin: "center center", objectPosition: "50% 20%" }}
                />
              </div>
              <h1 className="text-4xl md:text-5xl font-black mt-6">{jugador.nombre}</h1>
              <p className="text-xl md:text-2xl mt-3">{jugador.equipo ?? "Sin equipo"}</p>
              {jugador.numero !== null && <p className="text-lg mt-2">#{jugador.numero}</p>}
              {jugador.posicion && <p className="text-lg mt-1">{jugador.posicion}</p>}
            </div>

            {/* PROMEDIOS */}
            <div className="p-5 md:p-10">
              <h2 className="text-2xl md:text-3xl font-black text-center text-blue-900 mb-6">📊 Estadísticas de la temporada</h2>
              <div className={`grid grid-cols-2 gap-3 md:gap-5 ${promedios.length > 4 ? "md:grid-cols-3 lg:grid-cols-6" : "md:grid-cols-4"}`}>
                {promedios.map((p) => (
                  <div key={p.sigla} className={`${p.fondo} rounded-2xl p-4 md:p-6 text-center`}>
                    <p className="text-sm text-gray-600">{p.texto}</p>
                    <p className={`text-4xl md:text-5xl font-black mt-2 tabular-nums ${p.color}`}>{p.valor}</p>
                    <p className="font-bold mt-1">{p.sigla}</p>
                  </div>
                ))}
              </div>

              {/* TOTALES */}
              <div className={`grid grid-cols-2 gap-3 md:gap-5 mt-5 ${totales.length > 3 ? "md:grid-cols-5" : "md:grid-cols-3"}`}>
                {totales.map((t) => (
                  <div key={t.texto} className="border rounded-2xl p-4 text-center">
                    <p className="text-sm text-gray-500">{t.texto} totales</p>
                    <p className={`text-2xl md:text-3xl font-black tabular-nums ${t.color}`}>{t.valor}</p>
                  </div>
                ))}
              </div>

              {/* PARTIDO POR PARTIDO */}
              <h2 className="mt-10 mb-4 text-xl md:text-2xl font-black text-blue-900">🗓️ Partido por partido</h2>
              {juegos.length === 0 ? (
                <p className="rounded-2xl bg-slate-50 p-6 text-center text-slate-500">Todavía no tiene partidos finalizados esta temporada.</p>
              ) : (
                <div className="overflow-x-auto rounded-2xl border">
                  <table className="w-full text-sm" style={{ minWidth: 300 + (4 + (conTiros ? 2 : 0) + (conFaltas ? 1 : 0)) * 44 }}>
                    <thead>
                      <tr className="bg-slate-100 text-[11px] font-black uppercase text-gray-500">
                        <th className="px-3 py-2.5 text-left">Partido</th>
                        <th className={celda}>Res.</th>
                        <th className={celda}>PTS</th>
                        {conTiros && <th className={celda}>TC</th>}
                        {conTiros && <th className={celda}>TC%</th>}
                        <th className={celda}>REB</th>
                        <th className={celda}>AST</th>
                        {conFaltas && <th className={celda}>F</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {juegos.map(({ r, partido }) => {
                        const esLocal = partido.equipo_local?.trim().toLowerCase() === equipoNormalizado;
                        const rival = esLocal ? partido.equipo_visitante : partido.equipo_local;
                        const propios = Number(esLocal ? partido.puntos_local : partido.puntos_visitante) || 0;
                        const ajenos = Number(esLocal ? partido.puntos_visitante : partido.puntos_local) || 0;
                        const gano = propios > ajenos;
                        const enc = Number(r.tiros_encestados) || 0;
                        const intentosJuego = enc + (Number(r.tiros_fallados) || 0);
                        return (
                          <tr key={partido.id} className={`border-t ${jugo(r) ? "hover:bg-slate-50" : "text-slate-400"}`}>
                            <td className="px-3 py-2.5">
                              <Link href={ruta(`/resultados/${partido.id}`)} className="block hover:text-blue-700">
                                <span className="font-black">{esLocal ? "vs" : "@"} {rival}</span>
                                <span className="block text-xs text-slate-500">{partido.fecha}</span>
                              </Link>
                            </td>
                            <td className={`${celda} font-black ${gano ? "text-green-700" : "text-red-600"}`}>
                              {gano ? "G" : "P"} {propios}-{ajenos}
                            </td>
                            {jugo(r) ? (
                              <>
                                <td className={`${celda} text-base font-black text-blue-900`}>{Number(r.puntos) || 0}</td>
                                {conTiros && <td className={`${celda} font-bold`}>{intentosJuego > 0 ? `${enc}/${intentosJuego}` : "—"}</td>}
                                {conTiros && <td className={`${celda} text-slate-600`}>{porcentaje(enc, intentosJuego)}</td>}
                                <td className={`${celda} font-bold`}>{Number(r.rebotes) || 0}</td>
                                <td className={`${celda} font-bold`}>{Number(r.asistencias) || 0}</td>
                                {conFaltas && (
                                  <td className={`${celda} font-bold ${(Number(r.faltas) || 0) >= 5 ? "text-red-600" : ""}`}>{Number(r.faltas) || 0}</td>
                                )}
                              </>
                            ) : (
                              <td colSpan={3 + (conTiros ? 2 : 0) + (conFaltas ? 1 : 0)} className={`${celda} text-xs font-bold`}>
                                {r.estado === "lesionado" ? "Lesionado" : "No jugó"}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </>
  );
}

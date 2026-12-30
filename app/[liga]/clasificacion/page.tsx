import Image from "next/image";
import Link from "next/link";
import Navbar from "@/app/components/Navbar";
import TituloPagina from "@/app/components/ui/TituloPagina";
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
  puntos_local: number | null;
  puntos_visitante: number | null;
  estado: string | null;
};

function normalizar(valor: string | null | undefined) {
  return String(valor ?? "").trim().toLowerCase();
}

export const metadata = { title: "Clasificación" };

export default async function ClasificacionPage({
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
      "id, equipo_local, equipo_visitante, puntos_local, puntos_visitante, estado"
    )
      .eq("temporada_id", temporadaId)
      .eq("liga_id", liga.id)
    .eq("estado", "Finalizado")
    .eq("fase", "serie_regular")
    .order("id")
    .range(desde, hasta));

  const partidos = (data ?? []) as Partido[];

  if (error) {
    console.error("Error cargando clasificación:", error);
  }

  const tablaBase = equipos.map((equipo) => {
    let pj = 0;
    let pg = 0;
    let pp = 0;
    let pf = 0;
    let pc = 0;

    partidos.forEach((partido) => {
      if (
        partido.puntos_local === null ||
        partido.puntos_visitante === null
      ) {
        return;
      }

      const local = normalizar(partido.equipo_local);
      const visitante = normalizar(partido.equipo_visitante);
      const nombre = normalizar(equipo.nombre);

      if (local === nombre) {
        const favor = Number(partido.puntos_local);
        const contra = Number(partido.puntos_visitante);

        pj++;
        pf += favor;
        pc += contra;

        if (favor > contra) pg++;
        else if (favor < contra) pp++;
      }

      if (visitante === nombre) {
        const favor = Number(partido.puntos_visitante);
        const contra = Number(partido.puntos_local);

        pj++;
        pf += favor;
        pc += contra;

        if (favor > contra) pg++;
        else if (favor < contra) pp++;
      }
    });

    return {
      ...equipo,
      pj,
      pg,
      pp,
      pf,
      pc,
      dif: pf - pc,
      pct: pj > 0 ? pg / pj : 0,
    };
  });

  const obtenerDesempateDirecto = (
    equipoA: (typeof tablaBase)[number],
    equipoB: (typeof tablaBase)[number]
  ) => {
    const nombreA = normalizar(equipoA.nombre);
    const nombreB = normalizar(equipoB.nombre);

    let victoriasA = 0;
    let victoriasB = 0;
    let diferenciaA = 0;
    let diferenciaB = 0;
    let puntosFavorA = 0;
    let puntosFavorB = 0;

    partidos.forEach((partido) => {
      if (
        partido.puntos_local === null ||
        partido.puntos_visitante === null
      ) {
        return;
      }

      const local = normalizar(partido.equipo_local);
      const visitante = normalizar(partido.equipo_visitante);

      const directo =
        (local === nombreA && visitante === nombreB) ||
        (local === nombreB && visitante === nombreA);

      if (!directo) return;

      const puntosLocal = Number(partido.puntos_local);
      const puntosVisitante = Number(partido.puntos_visitante);

      if (local === nombreA) {
        puntosFavorA += puntosLocal;
        puntosFavorB += puntosVisitante;
        diferenciaA += puntosLocal - puntosVisitante;
        diferenciaB += puntosVisitante - puntosLocal;

        if (puntosLocal > puntosVisitante) victoriasA++;
        else if (puntosVisitante > puntosLocal) victoriasB++;
      } else {
        puntosFavorA += puntosVisitante;
        puntosFavorB += puntosLocal;
        diferenciaA += puntosVisitante - puntosLocal;
        diferenciaB += puntosLocal - puntosVisitante;

        if (puntosVisitante > puntosLocal) victoriasA++;
        else if (puntosLocal > puntosVisitante) victoriasB++;
      }
    });

    return {
      victoriasA,
      victoriasB,
      diferenciaA,
      diferenciaB,
      puntosFavorA,
      puntosFavorB,
    };
  };

  const tabla = [...tablaBase].sort((a, b) => {
    // 1. Récord: más victorias.
    if (b.pg !== a.pg) return b.pg - a.pg;

    // 2. Enfrentamiento directo.
    const directo = obtenerDesempateDirecto(a, b);

    if (directo.victoriasA !== directo.victoriasB) {
      return directo.victoriasB - directo.victoriasA;
    }

    // 3. Diferencia de puntos en enfrentamientos directos.
    if (directo.diferenciaA !== directo.diferenciaB) {
      return directo.diferenciaB - directo.diferenciaA;
    }

    // 4. Puntos a favor en enfrentamientos directos.
    if (directo.puntosFavorA !== directo.puntosFavorB) {
      return directo.puntosFavorB - directo.puntosFavorA;
    }

    // 5. Diferencia general.
    if (b.dif !== a.dif) return b.dif - a.dif;

    // 6. Puntos a favor general.
    if (b.pf !== a.pf) return b.pf - a.pf;

    // 7. Criterio estable.
    return a.nombre.localeCompare(b.nombre);
  });

  return (
    <>
      <Navbar />

      <main className="min-h-screen bg-fondo py-6 md:py-10">
        <div className="mx-auto max-w-6xl px-4">
          <TituloPagina subtitulo="Clasificación oficial de la Serie Regular. Los resultados de las finales se muestran por separado.">
            Tabla de posiciones · Serie Regular
          </TituloPagina>
          <p className="-mt-4 mb-6 text-sm font-semibold text-liga">
            {nombreLiga} {temporada}
          </p>

          {tabla.length === 0 ? (
          <section className="rounded-xl border border-linea bg-superficie p-10 text-center">
            <p className="font-black text-tinta">Todavía no hay equipos en la clasificación.</p>
            <p className="mt-2 text-sm text-tenue">Aparecerán cuando la liga registre sus equipos y partidos.</p>
          </section>
          ) : (
          <section className="overflow-hidden rounded-xl border border-linea bg-superficie">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse">
                <thead>
                  <tr className="border-b border-linea-fuerte text-xs font-semibold text-tenue">
                    <th scope="col" className="px-4 py-3 text-center">Pos.</th>
                    <th scope="col" className="px-4 py-3 text-left">Equipo</th>
                    <th scope="col" className="px-3 py-3 text-right">PJ</th>
                    <th scope="col" className="px-3 py-3 text-right">PG</th>
                    <th scope="col" className="px-3 py-3 text-right">PP</th>
                    <th scope="col" className="px-3 py-3 text-right">PF</th>
                    <th scope="col" className="px-3 py-3 text-right">PC</th>
                    <th scope="col" className="px-3 py-3 text-right">DIF</th>
                    <th scope="col" className="px-3 py-3 text-right">% G</th>
                  </tr>
                </thead>

                <tbody>
                  {tabla.map((equipo, index) => (
                    <tr
                      key={equipo.slug}
                      className={`border-b border-linea last:border-0 ${index === 0 ? "bg-liga-suave" : ""}`}
                    >
                      <td className="px-4 py-3 text-center text-lg font-extrabold text-tinta">
                        {index === 0 ? <span role="img" aria-label="Primer lugar" className="inline-flex h-8 w-8 items-center justify-center rounded-full text-base font-black bg-[#fde68a] text-[#854d0e]">1</span> : index === 1 ? <span role="img" aria-label="Segundo lugar" className="inline-flex h-8 w-8 items-center justify-center rounded-full text-base font-black bg-[#e5e7eb] text-[#374151]">2</span> : index === 2 ? <span role="img" aria-label="Tercer lugar" className="inline-flex h-8 w-8 items-center justify-center rounded-full text-base font-black bg-[#fed7aa] text-[#9a3412]">3</span> : index + 1}
                      </td>

                      <td className="px-4 py-3">
                        <Link
                          href={ruta(`/equipos/${equipo.slug}`)}
                          className="flex items-center gap-3 font-extrabold text-tinta hover:text-liga"
                        >
                          <Image
                            src={equipo.logo}
                            unoptimized
                            alt={equipo.nombre}
                            width={52}
                            height={52}
                            className="h-12 w-12 object-contain"
                          />
                          <span>{equipo.nombre}</span>
                        </Link>
                      </td>

                      <td className="px-3 py-3 text-right font-semibold text-tinta">{equipo.pj}</td>
                      <td className="px-3 py-3 text-right font-bold text-green-800">{equipo.pg}</td>
                      <td className="px-3 py-3 text-right font-semibold text-error">{equipo.pp}</td>
                      <td className="px-3 py-3 text-right font-semibold text-tinta">{equipo.pf}</td>
                      <td className="px-3 py-3 text-right font-semibold text-tinta">{equipo.pc}</td>

                      <td
                        className={`px-3 py-3 text-right font-bold ${
                          equipo.dif > 0
                            ? "text-green-800"
                            : equipo.dif < 0
                              ? "text-error"
                              : "text-tenue"
                        }`}
                      >
                        {equipo.dif > 0 ? "+" : ""}
                        {equipo.dif}
                      </td>

                      <td className="px-3 py-3 text-right font-bold text-tinta">
                        {equipo.pct.toFixed(3)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-2 gap-3 border-t border-linea p-4 text-center text-xs font-semibold text-tenue md:grid-cols-4">
              <span>PJ = Partidos jugados</span>
              <span>PG = Partidos ganados</span>
              <span>PP = Partidos perdidos</span>
              <span>DIF = Puntos a favor − puntos en contra</span>
            </div>

            <div className="border-t border-linea bg-liga-suave px-5 py-4 text-center text-xs font-semibold text-tinta">
              Desempate: enfrentamiento directo → diferencia de puntos directos → puntos a favor directos → diferencia general → puntos a favor general.
            </div>
          </section>
          )}

          <div className="mt-6">
            <Link
              href={ruta("/equipos")}
              className="inline-flex min-h-11 items-center rounded-lg bg-liga px-6 py-3 font-bold text-liga-texto hover:brightness-110"
            >
              ← Ver equipos
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}

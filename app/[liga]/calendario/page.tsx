"use client";

import { useEffect, useState } from "react";
import { CalendarDays, CircleDot, Clock, MapPin } from "lucide-react";
import Navbar from "@/app/components/Navbar";
import { supabase } from "@/lib/supabase";
import { useLiga } from "@/app/components/LigaContext";
import { Aviso, Boton, TituloPagina } from "@/app/components/ui";
import { traerTodo } from "@/lib/paginar";
import type { PartidoBD } from "@/lib/tipos-db";

// Columnas que pide la consulta; local, visitante y fecha siempre vienen con valor.
type PartidoCalendarioBD = Omit<
  Pick<PartidoBD, "id" | "equipo_local" | "equipo_visitante" | "fecha" | "hora" | "cancha" | "puntos_local" | "puntos_visitante" | "estado">,
  "equipo_local" | "equipo_visitante" | "fecha"
> & { equipo_local: string; equipo_visitante: string; fecha: string };

type Partido = {
  id: number;
  local: string;
  visitante: string;
  fecha: string;
  hora: string | null;
  cancha: string | null;
  puntosLocal: number | null;
  puntosVisitante: number | null;
  estado: string | null;
};

function formatearFecha(fecha: string) {
  if (!fecha) return "";

  const partes = fecha.split("-");

  if (partes.length !== 3) return fecha;

  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function obtenerDia(fecha: string) {
  if (!fecha) return "";

  const [year, month, day] = fecha.split("-").map(Number);
  if (!year || !month || !day) return "";

  const date = new Date(year, month - 1, day);

  return new Intl.DateTimeFormat("es-DO", {
    weekday: "long",
  }).format(date);
}

export default function Calendario() {
  const { liga, equipos: equiposLiga, ruta, nombre: nombreLiga, temporada, equipo: equipoLiga, temporadaId } = useLiga();
  const [partidos, setPartidos] = useState<Partido[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    async function cargarPartidos() {
      const { data, error } = await traerTodo((desde, hasta) => supabase
        .from("partidos")
        .select(
          `
          id,
          equipo_local,
          equipo_visitante,
          fecha,
          hora,
          cancha,
          puntos_local,
          puntos_visitante,
          estado
        `
        )
      .eq("temporada_id", temporadaId)
      .eq("liga_id", liga.id)
        .order("fecha", { ascending: true })
        .order("hora", { ascending: true })
        .order("id")
        .range(desde, hasta));

      if (error) {
        console.error("Error al cargar calendario:", error);
        setError(true);
        setCargando(false);
        return;
      }

      const partidosFormateados: Partido[] = (data ?? []).map(
        (partido: PartidoCalendarioBD) => ({
          id: partido.id,
          local: partido.equipo_local,
          visitante: partido.equipo_visitante,
          fecha: partido.fecha,
          hora: partido.hora,
          cancha: partido.cancha,
          puntosLocal:
            partido.puntos_local === null ||
            partido.puntos_local === undefined
              ? null
              : Number(partido.puntos_local),
          puntosVisitante:
            partido.puntos_visitante === null ||
            partido.puntos_visitante === undefined
              ? null
              : Number(partido.puntos_visitante),
          estado: partido.estado,
        })
      );

      setPartidos(partidosFormateados);
      setCargando(false);
    }

    cargarPartidos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intento]);

  const proximosPartidos = partidos.filter((partido) => {
    const estado = partido.estado?.toLowerCase().trim();

    return estado !== "finalizado" && estado !== "finalizada";
  });

  return (
    <>
      <Navbar />

      <main className="min-h-screen bg-fondo py-6 md:py-10">
        <div className="mx-auto max-w-6xl px-4">
          <TituloPagina subtitulo={`Próximos partidos · ${nombreLiga} ${temporada}`}>
            Calendario
          </TituloPagina>

          {cargando ? (
            <p role="status" className="rounded-xl border border-linea bg-superficie p-12 text-center font-semibold text-tenue">
              Cargando calendario…
            </p>
          ) : error ? (
            <div className="space-y-3">
              <Aviso tipo="error">
                No se pudo cargar el calendario. Revisa tu conexión e inténtalo de nuevo.
              </Aviso>
              <Boton
                variante="secundario"
                onClick={() => {
                  setCargando(true);
                  setError(false);
                  setIntento((n) => n + 1);
                }}
              >
                Reintentar
              </Boton>
            </div>
          ) : proximosPartidos.length === 0 ? (
            <div className="rounded-xl border border-linea bg-superficie p-12 text-center">
              <div className="mb-3 flex justify-center text-tenue"><CalendarDays size={40} aria-hidden="true" className="inline-block shrink-0" /></div>
              <p className="text-lg font-bold text-tinta">
                No hay próximos partidos programados.
              </p>
            </div>
          ) : (
            <div className={proximosPartidos.length === 1 ? "mx-auto max-w-xl" : "grid gap-5 md:grid-cols-2"}>
              {proximosPartidos.map((partido) => {
                const logoLocal = equipoLiga(partido.local)?.logo ?? null;
                const logoVisitante = equipoLiga(partido.visitante)?.logo ?? null;

                return (
                  <article
                    key={partido.id}
                    className="overflow-hidden rounded-xl border border-linea bg-superficie"
                  >
                    <div className="flex items-center justify-between border-b border-linea-fuerte px-5 py-3">
                      <span className="text-xs font-semibold text-tenue">Próximo partido</span>
                      <span className="inline-flex items-center gap-2 rounded-full bg-liga-suave px-3 py-1 text-xs font-semibold text-tinta">
                        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-liga" />
                        Próximamente
                      </span>
                    </div>

                    <div className="px-4 py-6 sm:px-6">
                      <div className="flex items-center justify-between gap-2 sm:gap-4">
                        <div className="min-w-0 flex-1 text-center">
                          <div className="mx-auto flex h-28 w-full max-w-[170px] items-center justify-center rounded-xl border border-linea bg-fondo p-3 sm:h-36">
                            {logoLocal ? (
                              <img
                                src={logoLocal}
                                alt={`Logo ${partido.local}`}
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <CircleDot size={48} aria-hidden="true" className="inline-block shrink-0 text-tenue" />
                            )}
                          </div>
                          <h2 className="mt-3 truncate text-base font-extrabold text-tinta sm:text-lg">
                            {partido.local}
                          </h2>
                          <span className="text-xs font-semibold text-tenue">Local</span>
                        </div>

                        <span aria-hidden="true" className="shrink-0 text-xl font-extrabold text-tenue">
                          vs
                        </span>

                        <div className="min-w-0 flex-1 text-center">
                          <div className="mx-auto flex h-28 w-full max-w-[170px] items-center justify-center rounded-xl border border-linea bg-fondo p-3 sm:h-36">
                            {logoVisitante ? (
                              <img
                                src={logoVisitante}
                                alt={`Logo ${partido.visitante}`}
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <CircleDot size={48} aria-hidden="true" className="inline-block shrink-0 text-tenue" />
                            )}
                          </div>
                          <h2 className="mt-3 truncate text-base font-extrabold text-tinta sm:text-lg">
                            {partido.visitante}
                          </h2>
                          <span className="text-xs font-semibold text-tenue">Visitante</span>
                        </div>
                      </div>

                      <dl className="mt-6 grid grid-cols-2 gap-3">
                        <div className="rounded-lg border border-linea p-3 text-center">
                          <dt className="inline-flex items-center gap-1.5 text-xs font-semibold text-tenue">
                            <CalendarDays size={14} aria-hidden="true" className="inline-block shrink-0" />Fecha
                          </dt>
                          <dd className="mt-1 text-lg font-extrabold text-tinta">
                            {formatearFecha(partido.fecha)}
                          </dd>
                          <dd className="text-xs font-semibold capitalize text-tenue">
                            {obtenerDia(partido.fecha)}
                          </dd>
                        </div>

                        <div className="rounded-lg border border-linea p-3 text-center">
                          <dt className="inline-flex items-center gap-1.5 text-xs font-semibold text-tenue">
                            <Clock size={14} aria-hidden="true" className="inline-block shrink-0" />Hora
                          </dt>
                          <dd className="mt-1 text-lg font-extrabold text-tinta">
                            {partido.hora || "Por confirmar"}
                          </dd>
                        </div>

                        <div className="col-span-2 rounded-lg border border-linea p-3 text-center">
                          <dt className="inline-flex items-center gap-1.5 text-xs font-semibold text-tenue">
                            <MapPin size={14} aria-hidden="true" className="inline-block shrink-0" />Lugar
                          </dt>
                          <dd className="mt-1 text-base font-extrabold text-tinta">
                            {partido.cancha || "Por confirmar"}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="border-t border-linea px-5 py-3 text-center">
                      <p className="text-xs font-semibold text-tenue">{liga.nombre}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </>
  );
}

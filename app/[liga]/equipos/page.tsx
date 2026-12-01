"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";

import { supabase } from "@/lib/supabase";
import Navbar from "@/app/components/Navbar";
import { useLiga } from "@/app/components/LigaContext";
import { colorDeEquipo, estiloDeEquipo, LIGA_HISTORICA } from "@/lib/liga";

type EquipoPosicion = {
  nombre: string;
  slug: string;
  logo: string;
  ganados: number;
  perdidos: number;
  jj: number;
  pct: string;
};

const ORDEN_EQUIPOS = [
  "Gladiadores",
  "Vikingos",
  "Titanes",
  "Espartanos",
];

const ESTILOS_EQUIPOS: Record<
  string,
  {
    fondo: string;
    texto: string;
    borde: string;
  }
> = {
  Gladiadores: {
    fondo: "from-green-600 via-green-700 to-green-950",
    texto: "text-white",
    borde: "border-green-400",
  },

  Vikingos: {
    fondo: "from-purple-600 via-purple-700 to-purple-950",
    texto: "text-white",
    borde: "border-purple-400",
  },

  Titanes: {
    fondo: "from-red-600 via-red-700 to-red-950",
    texto: "text-white",
    borde: "border-red-400",
  },

  Espartanos: {
    fondo: "from-yellow-400 via-yellow-500 to-amber-600",
    texto: "text-slate-900",
    borde: "border-yellow-300",
  },
};

export default function Equipos() {
  const { liga, equipos, ruta, nombre: nombreLiga, temporada, temporadaId } = useLiga();
  const [posiciones, setPosiciones] = useState<
    EquipoPosicion[]
  >([]);

  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    const cargarEquipos = async () => {
      try {
        setCargando(true);

        const { data: partidosData, error } =
          await supabase
            .from("partidos")
            .select("*")
      .eq("temporada_id", temporadaId)
      .eq("liga_id", liga.id)
            .eq("estado", "Finalizado");

        if (error) {
          console.error(
            "Error cargando partidos:",
            error
          );

          setPosiciones(
            equipos.map((equipo: any) => ({
              ...equipo,
              ganados: 0,
              perdidos: 0,
              jj: 0,
              pct: ".000",
            }))
          );

          return;
        }

        const posicionesCalculadas =
          equipos.map((equipo: any) => {
            let ganados = 0;
            let perdidos = 0;

            (partidosData ?? []).forEach(
              (partido: any) => {
                const local =
                  partido.equipo_local ??
                  partido.local ??
                  "";

                const visitante =
                  partido.equipo_visitante ??
                  partido.visitante ??
                  "";

                const puntosLocal = Number(
                  partido.puntos_local ??
                    partido.puntosLocal ??
                    0
                );

                const puntosVisitante = Number(
                  partido.puntos_visitante ??
                    partido.puntosVisitante ??
                    0
                );

                if (!local || !visitante) {
                  return;
                }

                if (
                  puntosLocal === 0 &&
                  puntosVisitante === 0
                ) {
                  return;
                }

                const nombreEquipo = String(
                  equipo.nombre
                )
                  .trim()
                  .toLowerCase();

                const nombreLocal = String(local)
                  .trim()
                  .toLowerCase();

                const nombreVisitante =
                  String(visitante)
                    .trim()
                    .toLowerCase();

                if (
                  nombreLocal === nombreEquipo
                ) {
                  if (
                    puntosLocal > puntosVisitante
                  ) {
                    ganados++;
                  } else if (
                    puntosLocal < puntosVisitante
                  ) {
                    perdidos++;
                  }
                }

                if (
                  nombreVisitante === nombreEquipo
                ) {
                  if (
                    puntosVisitante > puntosLocal
                  ) {
                    ganados++;
                  } else if (
                    puntosVisitante < puntosLocal
                  ) {
                    perdidos++;
                  }
                }
              }
            );

            const jj = ganados + perdidos;

            return {
              ...equipo,
              ganados,
              perdidos,
              jj,
              pct:
                jj === 0
                  ? ".000"
                  : (ganados / jj).toFixed(3),
            };
          });

        setPosiciones(posicionesCalculadas);
      } catch (error) {
        console.error(
          "Error inesperado cargando equipos:",
          error
        );

        setPosiciones(
          equipos.map((equipo: any) => ({
            ...equipo,
            ganados: 0,
            perdidos: 0,
            jj: 0,
            pct: ".000",
          }))
        );
      } finally {
        setCargando(false);
      }
    };

    cargarEquipos();
  }, []);

  if (cargando) {
    return (
      <main className="min-h-screen bg-slate-100">
        <div className="max-w-6xl mx-auto px-4 py-4 md:px-8 md:py-8">
          <Navbar />

          <div className="min-h-[500px] flex items-center justify-center">
            <div className="text-center">
              <div className="w-12 h-12 border-4 border-blue-900 border-t-transparent rounded-full animate-spin mx-auto mb-5" />

              <p className="text-xl font-bold text-blue-900">
                Cargando equipos...
              </p>
            </div>
          </div>
        </div>
      </main>
    );
  }

  // Orden propio de LIBAVIME; el resto de equipos, en orden alfabético.
  const posicionOrden = (nombre: string) => {
    const i = ORDEN_EQUIPOS.indexOf(nombre);
    return i === -1 ? ORDEN_EQUIPOS.length : i;
  };
  const equiposOrdenados = [...posiciones].sort(
    (a, b) =>
      posicionOrden(a.nombre) - posicionOrden(b.nombre) ||
      a.nombre.localeCompare(b.nombre)
  );

  return (
    <main className="min-h-screen bg-slate-100">
      <div className="max-w-6xl mx-auto px-4 py-4 md:px-8 md:py-8">
        <Navbar />

        <section className="mt-20 mb-10 text-center">
          <p className="text-sm md:text-base font-bold tracking-[0.25em] text-blue-700 uppercase">
            {nombreLiga}
          </p>

          <h1 className="text-4xl md:text-5xl font-black text-blue-950 mt-2">
            🏀 Nuestros Equipos
          </h1>

          <p className="text-gray-600 mt-3 text-base md:text-lg">
            Conoce los {equiposOrdenados.length} equipos que compiten
            en {nombreLiga} {temporada}
          </p>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6">
          {equiposOrdenados.map((equipo) => {
            // LIBAVIME conserva sus estilos; las demás ligas usan el color de cada equipo.
            const propio =
              liga.slug === LIGA_HISTORICA && ESTILOS_EQUIPOS[equipo.nombre]
                ? null
                : estiloDeEquipo(colorDeEquipo(equipos.find((e) => e.nombre === equipo.nombre) ?? { nombre: equipo.nombre }));
            const estilo =
              (!propio && ESTILOS_EQUIPOS[equipo.nombre]) || {
                fondo: "from-slate-700 via-slate-800 to-slate-950",
                texto: "text-white",
                borde: "border-slate-400",
              };

            return (
              <Link
                key={equipo.nombre}
                href={ruta(`/equipos/${equipo.slug}`)}
                className={`
                  group
                  relative
                  overflow-hidden
                  bg-gradient-to-br
                  ${estilo.fondo}
                  rounded-3xl
                  border
                  ${estilo.borde}
                  shadow-xl
                  hover:shadow-2xl
                  transition-all
                  duration-300
                  hover:-translate-y-2
                `}
                style={propio ? { backgroundImage: propio.degradado, borderColor: propio.borde, color: propio.texto } : undefined}
              >
                <div className="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-white/10" />

                <div className="absolute -left-12 -bottom-12 w-44 h-44 rounded-full bg-black/10" />

                <div className="relative h-64 md:h-72 flex items-center justify-center p-8">
                 <Image
  src={equipo.logo}
  alt={`Logo ${equipo.nombre}`}
  width={equipo.nombre === "Titanes" ? 260 : 220}
  height={equipo.nombre === "Titanes" ? 260 : 220}
  className="
    max-h-full
    w-auto
    object-contain
    drop-shadow-2xl
    transition-transform
    duration-300
    group-hover:scale-110
  "
/>
                </div>

                <div
                  className={`
                    relative
                    px-6
                    pb-7
                    text-center
                    ${propio ? "" : estilo.texto}
                  `}
                  style={propio ? { color: propio.texto } : undefined}
                >
                  <h2 className="text-2xl md:text-3xl font-black">
                    {equipo.nombre}
                  </h2>

                  <p className="mt-2 font-semibold opacity-90">
                    Plantilla de jugadores
                  </p>

                  <div className="mt-5 grid grid-cols-3 gap-2">
                    <div className="bg-black/20 backdrop-blur-sm rounded-xl py-3">
                      <p className="text-xs font-bold opacity-80">
                        JJ
                      </p>

                      <p className="text-xl font-black">
                        {equipo.jj}
                      </p>
                    </div>

                    <div className="bg-black/20 backdrop-blur-sm rounded-xl py-3">
                      <p className="text-xs font-bold opacity-80">
                        G
                      </p>

                      <p className="text-xl font-black">
                        {equipo.ganados}
                      </p>
                    </div>

                    <div className="bg-black/20 backdrop-blur-sm rounded-xl py-3">
                      <p className="text-xs font-bold opacity-80">
                        P
                      </p>

                      <p className="text-xl font-black">
                        {equipo.perdidos}
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 bg-white/15 rounded-xl py-3 font-bold group-hover:bg-white/25 transition">
                    Ver plantilla →
                  </div>
                </div>
              </Link>
            );
          })}
        </section>


      </div>
    </main>
  );
}
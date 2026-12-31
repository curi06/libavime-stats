"use client";

import Navbar from "@/app/components/Navbar";
import Image from "next/image";
import Link from "next/link";
import { User } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useLiga } from "@/app/components/LigaContext";
import { TituloPagina } from "@/app/components/ui";
import { traerTodo } from "@/lib/paginar";
import { cargarEquiposDeTemporada, plantillaDeTemporada } from "@/lib/equipo-temporada";
import { esTemporadaAnterior } from "@/lib/liga";
import type { JugadorBD } from "@/lib/tipos-db";

type JugadorConEstadisticas = Omit<JugadorBD, "nombre" | "ppg" | "rpg" | "apg"> & {
  nombre: string;
  ppg: number;
  rpg: number;
  apg: number;
  partidos_jugados: number;
};

export default function Jugadores() {
  const { liga, equipos: equiposLiga, ruta, nombre: nombreLiga, temporada, temporadaId, temporadas } = useLiga();
  const { logo: logoDeLiga } = useLiga();
  const [jugadores, setJugadores] = useState<JugadorConEstadisticas[]>([]);
  const [cargando, setCargando] = useState(true);


  async function cargarJugadores() {
    setCargando(true);

    const { data: jugadoresData, error: jugadoresError } = await traerTodo((desde, hasta) =>
      supabase
        .from("jugadores")
        .select("*")
        .eq("liga_id", liga.id)
        .order("nombre")
        .order("id")
        .range(desde, hasta)
    );

    const { data: estadisticasData, error: estadisticasError } =
      await supabase
        .from("estadisticas_jugadores")
        .select("*")
      .eq("temporada_id", temporadaId)
      .eq("liga_id", liga.id);

    console.log("JUGADORES:", jugadoresData);
    console.log("ERROR JUGADORES:", jugadoresError);

    console.log("ESTADISTICAS:", estadisticasData);
    console.log("ERROR ESTADISTICAS:", estadisticasError);

    // En una temporada anterior, los jugadores de entonces con su equipo.
    const { equipos: equiposTemporada, error: errorTemporada } = !esTemporadaAnterior(temporadas, temporadaId)
      ? { equipos: null, error: null }
      : await cargarEquiposDeTemporada(liga.id, temporadaId);
    if (errorTemporada) console.error("Error cargando los equipos de la temporada:", errorTemporada);

    if (jugadoresData) {
      const jugadoresCompletos = plantillaDeTemporada(jugadoresData, equiposTemporada).map((jugador) => {
        const estadisticas = estadisticasData?.find(
          (estadistica) => estadistica.jugador_id === jugador.id
        );

        return {
          ...jugador,
          ppg: estadisticas?.ppg ?? 0,
          rpg: estadisticas?.rpg ?? 0,
          apg: estadisticas?.apg ?? 0,
          partidos_jugados: estadisticas?.partidos_jugados ?? 0,
        };
      });

      // Lista pública: solo jugadores activos.
      setJugadores(jugadoresCompletos.filter((j) => j.activo !== false));
    }

    setCargando(false);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial desde la API
    cargarJugadores();
  }, []);

  if (cargando) {
    return (
      <>
        <Navbar />

        <main className="min-h-screen bg-fondo flex items-center justify-center">
          <p role="status" className="text-xl font-bold text-tinta">
            Cargando jugadores…
          </p>
        </main>
      </>
    );
  }

  return (
    <>
      <Navbar />

      <main className="min-h-screen bg-fondo">
        <div className="max-w-6xl mx-auto px-4 py-6 md:py-10">

          <TituloPagina>
            <User size={22} aria-hidden="true" className="mr-1.5 inline-block align-[-0.125em]" />Jugadores {nombreLiga}
          </TituloPagina>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

            {jugadores.map((jugador) => (
              <Link
                key={jugador.id}
                href={ruta(`/jugadores/${jugador.slug}`)}
                className="bg-superficie border border-linea p-6 rounded-xl text-center hover:border-liga transition block"
              >

                {/* FOTO DEL JUGADOR */}
                <div className="w-48 h-48 mx-auto mb-4 overflow-hidden rounded-full border-4 border-liga">

                  <Image
                    src={
                      jugador.foto
                        ? jugador.foto
                        : logoDeLiga
                    }
                    alt={jugador.nombre}
                    width={192}
                    height={192}
                    unoptimized
                    className="w-full h-full object-cover scale-125"
                    onError={(e) => {
                      console.error(
                        "❌ ERROR FOTO:",
                        jugador.nombre,
                        jugador.foto
                      );

                      e.currentTarget.src = logoDeLiga;
                    }}
                  />

                </div>

                {/* LOGO DE LA LIGA */}
                <Image
                  src={logoDeLiga}
                  alt={nombreLiga}
                  width={60}
                  height={60}
                  className="mx-auto mb-2"
                />

                {/* NOMBRE */}
                <h2 className="text-xl font-extrabold text-tinta">
                  {jugador.nombre}
                </h2>

                {/* NUMERO Y POSICION */}
                <p className="text-tenue">
                  #{jugador.numero} • {jugador.posicion}
                </p>

                {/* EQUIPO */}
                <p className="text-tinta">
                  Equipo: {jugador.equipo}
                </p>

                {/* PARTIDOS */}
                <p className="text-sm text-tenue mt-2">
                  {jugador.partidos_jugados} PJ
                </p>

                {/* ESTADISTICAS */}
                <div className="grid grid-cols-3 gap-2 mt-4">

                  <div className="bg-liga-suave border border-linea rounded-lg p-2">
                    <p className="text-xs font-semibold">
                      PPG
                    </p>

                    <p className="text-xl font-bold">
                      {jugador.ppg}
                    </p>
                  </div>

                  <div className="bg-liga-suave border border-linea rounded-lg p-2">
                    <p className="text-xs font-semibold">
                      RPG
                    </p>

                    <p className="text-xl font-bold">
                      {jugador.rpg}
                    </p>
                  </div>

                  <div className="bg-liga-suave border border-linea rounded-lg p-2">
                    <p className="text-xs font-semibold">
                      APG
                    </p>

                    <p className="text-xl font-bold">
                      {jugador.apg}
                    </p>
                  </div>

                </div>

              </Link>
            ))}

          </div>

        </div>
      </main>
    </>
  );
}
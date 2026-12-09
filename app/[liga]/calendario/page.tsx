"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Navbar from "@/app/components/Navbar";
import { useLiga } from "@/app/components/LigaContext";
import { TituloPagina } from "@/app/components/ui";
import ActividadesAnio from "@/app/components/calendario/ActividadesAnio";
import PartidosTorneo from "@/app/components/calendario/PartidosTorneo";

function CalendarioContenido() {
  const { nombre: nombreLiga, temporada, ruta } = useLiga();
  const router = useRouter();
  const vista = useSearchParams().get("vista") === "partidos" ? "partidos" : "actividades";

  function cambiar(nueva: "actividades" | "partidos") {
    router.replace(nueva === "partidos" ? `${ruta("/calendario")}?vista=partidos` : ruta("/calendario"), { scroll: false });
  }

  const clasePestana = (activa: boolean) =>
    `min-h-11 flex-1 rounded-lg px-4 py-2 text-sm font-bold transition sm:flex-none ${
      activa ? "bg-liga text-liga-texto" : "border border-linea-fuerte bg-superficie text-tinta hover:bg-fondo"
    }`;

  return (
    <>
      <Navbar />

      <main className="min-h-screen bg-fondo py-6 md:py-10">
        <div className="mx-auto max-w-6xl px-4">
          <TituloPagina
            subtitulo={vista === "partidos" ? `Próximos partidos · ${nombreLiga} ${temporada}` : `Actividades de ${nombreLiga}`}
          >
            Calendario
          </TituloPagina>

          <div role="group" aria-label="Contenido del calendario" className="mb-6 flex gap-2">
            <button type="button" aria-pressed={vista === "actividades"} onClick={() => cambiar("actividades")} className={clasePestana(vista === "actividades")}>
              Actividades del año
            </button>
            <button type="button" aria-pressed={vista === "partidos"} onClick={() => cambiar("partidos")} className={clasePestana(vista === "partidos")}>
              Partidos del torneo
            </button>
          </div>

          {vista === "partidos" ? <PartidosTorneo /> : <ActividadesAnio />}
        </div>
      </main>
    </>
  );
}

export default function Calendario() {
  return (
    <Suspense fallback={null}>
      <CalendarioContenido />
    </Suspense>
  );
}

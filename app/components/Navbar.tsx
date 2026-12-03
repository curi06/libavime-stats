"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLiga } from "@/app/components/LigaContext";
import SelectorTemporada from "@/app/components/SelectorTemporada";

const ENLACES = [
  { ruta: "/", texto: "Inicio" },
  { ruta: "/calendario", texto: "Calendario" },
  { ruta: "/resultados", texto: "Resultados" },
  { ruta: "/clasificacion", texto: "Clasificación" },
  { ruta: "/estadisticas", texto: "Estadísticas" },
  { ruta: "/equipos", texto: "Equipos" },
  { ruta: "/jugadores", texto: "Jugadores" },
  { ruta: "/mvp", texto: "MVP" },
  // Antes vivía en "Herramientas" de la portada, sin condición.
  { ruta: "/planilla", texto: "Planilla" },
];

export default function Navbar() {
  const { ruta, nombre, logo } = useLiga();
  const pathname = usePathname();
  // El menú queda abierto solo en la ruta donde se abrió: al navegar se cierra.
  const [abiertoEn, setAbiertoEn] = useState<string | null>(null);
  const menuAbierto = abiertoEn === pathname;
  const setMenuAbierto = (abrir: boolean) => setAbiertoEn(abrir ? pathname : null);

  // Cierra con Escape.
  useEffect(() => {
    if (!menuAbierto) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAbiertoEn(null);
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [menuAbierto]);

  const esActivo = (destino: string) => {
    const href = ruta(destino);
    return destino === "/" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
  };

  const claseEnlace = (destino: string) =>
    `rounded-md px-3 py-2 text-sm font-bold transition hover:bg-black/10 ${
      esActivo(destino) ? "bg-black/15 underline decoration-2 underline-offset-8" : ""
    }`;

  return (
    <nav aria-label="Principal" className="sticky top-0 z-30 w-full bg-liga text-liga-texto shadow-md">
      <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-4">
        <Link href={ruta("/")} className="flex items-center gap-3 py-2 font-black text-lg">
          <Image src={logo} alt="" width={40} height={40} className="object-contain" />
          <span>{nombre}</span>
        </Link>

        {/* PC */}
        <div className="hidden md:flex items-center gap-1">
          {ENLACES.map((e) => (
            <Link
              key={e.ruta}
              href={ruta(e.ruta)}
              aria-current={esActivo(e.ruta) ? "page" : undefined}
              className={claseEnlace(e.ruta)}
            >
              {e.texto}
            </Link>
          ))}
          <div className="ml-2">
            <SelectorTemporada claro />
          </div>
        </div>

        {/* Móvil */}
        <button
          type="button"
          onClick={() => setMenuAbierto(!menuAbierto)}
          aria-label={menuAbierto ? "Cerrar menú" : "Abrir menú"}
          aria-expanded={menuAbierto}
          aria-controls="menu-movil"
          className="md:hidden flex h-11 w-11 items-center justify-center rounded-md text-2xl hover:bg-black/10"
        >
          <span aria-hidden="true">{menuAbierto ? "✕" : "☰"}</span>
        </button>
      </div>

      {menuAbierto && (
        <div id="menu-movil" className="md:hidden border-t border-white/20 px-4 pb-4 pt-2">
          <div className="flex flex-col gap-1">
            {ENLACES.map((e) => (
              <Link
                key={e.ruta}
                href={ruta(e.ruta)}
                aria-current={esActivo(e.ruta) ? "page" : undefined}
                className={`flex min-h-11 items-center ${claseEnlace(e.ruta)}`}
              >
                {e.texto}
              </Link>
            ))}
            <div className="pt-2">
              <SelectorTemporada claro />
            </div>
          </div>
        </div>
      )}
    </nav>
  );
}

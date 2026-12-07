"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useLiga } from "@/app/components/LigaContext";

type Paso = { listo: boolean; titulo: string; detalle: string; ruta: string };

/**
 * Lista de primeros pasos para una liga nueva. Se oculta sola cuando
 * todo está configurado.
 */
export default function PrimerosPasos() {
  const { liga, equipos, ruta, temporadas } = useLiga();
  const equiposActivos = equipos.filter((e) => e.activo !== false).length;
  const [verTodo, setVerTodo] = useState(false);
  const [conteo, setConteo] = useState<{ jugadores: number; partidos: number; miembros: number; esAdmin: boolean } | null>(null);

  useEffect(() => {
    let activo = true;
    const contar = (tabla: string) =>
      supabase.from(tabla).select("*", { count: "exact", head: true }).eq("liga_id", liga.id);
    void Promise.all([
      contar("jugadores").eq("activo", true),
      contar("partidos"),
      contar("miembros_liga"),
      supabase.rpc("mi_rol_en_liga", { p_liga: liga.id }),
    ]).then(([j, p, m, rol]) => {
      if (activo) {
        setConteo({
          jugadores: j.count ?? 0,
          partidos: p.count ?? 0,
          miembros: m.count ?? 0,
          esAdmin: rol.data === "Administrador",
        });
      }
    });
    return () => {
      activo = false;
    };
  }, [liga.id]);

  // Solo para administradores: los pasos enlazan a pantallas de administración.
  if (!conteo || !conteo.esAdmin) return null;

  const pasos: Paso[] = [
    {
      listo: Boolean(liga.logo_url),
      titulo: "Personaliza tu liga",
      detalle: "Sube el logo de tu liga.",
      ruta: "/admin/configuracion",
    },
    {
      listo: equiposActivos >= 2,
      titulo: "Registra los equipos",
      detalle: `${equiposActivos} registrados (mínimo 2).`,
      ruta: "/admin/equipos",
    },
    {
      listo: conteo.jugadores > 0,
      titulo: "Agrega jugadores",
      detalle: `${conteo.jugadores} registrados.`,
      ruta: "/admin/jugadores",
    },
    {
      listo: temporadas.length > 0,
      titulo: "Crea una temporada",
      detalle: `${temporadas.length} creadas.`,
      ruta: "/admin/temporadas",
    },
    {
      listo: conteo.partidos > 0,
      titulo: "Programa los partidos",
      detalle: `${conteo.partidos} en el calendario.`,
      ruta: "/admin/partidos",
    },
    {
      listo: conteo.miembros > 1,
      titulo: "Invita a tu equipo de planilla",
      detalle: "Quien anota las estadísticas en vivo.",
      ruta: "/admin/miembros",
    },
  ];

  const completados = pasos.filter((p) => p.listo).length;
  if (completados === pasos.length) return null;
  // Lo hecho se oculta para no ocupar la pantalla; se puede desplegar.
  const visibles = verTodo ? pasos : pasos.filter((p) => !p.listo);

  return (
    <section className="rounded-xl border border-linea bg-superficie p-4 md:p-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-bold text-tinta">Primeros pasos</h2>
        <span className="rounded-full bg-liga-suave px-3 py-1 text-sm font-bold text-tinta">
          {completados} de {pasos.length}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Progreso de los primeros pasos"
        aria-valuemin={0}
        aria-valuemax={pasos.length}
        aria-valuenow={completados}
        aria-valuetext={`${completados} de ${pasos.length} pasos completados`}
        className="mt-3 h-2 overflow-hidden rounded-full bg-linea"
      >
        <div className="h-full bg-liga transition-all" style={{ width: `${(completados / pasos.length) * 100}%` }} />
      </div>
      <ol className="mt-3 space-y-2">
        {visibles.map((paso) => (
          <li key={paso.titulo}>
            <Link
              href={ruta(paso.ruta)}
              className={`flex min-h-11 items-center gap-3 rounded-lg border border-linea bg-superficie p-3 transition hover:bg-fondo ${paso.listo ? "opacity-80" : ""}`}
            >
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-bold ${paso.listo ? "bg-exito text-white" : "bg-liga-suave text-tinta"}`}>
                {paso.listo ? <span aria-hidden="true">✓</span> : pasos.indexOf(paso) + 1}
              </span>
              <span>
                <span className={`block font-bold ${paso.listo ? "text-tenue line-through" : "text-tinta"}`}>
                  {paso.listo && <span className="sr-only">Listo: </span>}
                  {paso.titulo}
                </span>
                <span className="text-sm text-tenue">{paso.detalle}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      {completados > 0 && (
        <button type="button" onClick={() => setVerTodo((v) => !v)} className="mt-2 min-h-11 text-sm font-bold text-liga underline">
          {verTodo ? "Ocultar lo que ya está listo" : `Ver los ${completados} pasos listos`}
        </button>
      )}
    </section>
  );
}

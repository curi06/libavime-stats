"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLiga } from "@/app/components/LigaContext";
import { Aviso } from "@/app/components/ui";
import { supabase } from "@/lib/supabase";
import { diasEntre, formatoFecha } from "@/lib/planes";
import type { ResumenPlan } from "@/lib/tipos-db";

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Aviso del estado del plan para administradores (modo observación: solo informa). */
export default function AvisoPlan() {
  const { liga, ruta } = useLiga();
  const [resumen, setResumen] = useState<ResumenPlan | null>(null);

  useEffect(() => {
    let vivo = true;
    supabase.rpc("resumen_plan", { p_liga: liga.id }).then(({ data, error }) => {
      if (vivo && !error && data) setResumen(data as ResumenPlan);
    });
    return () => {
      vivo = false;
    };
  }, [liga.id]);

  if (!resumen || !resumen.vence_el) return null;
  const faltan = diasEntre(resumen.hoy, resumen.vence_el);
  let texto = "";
  let alerta = false;

  if (resumen.estado === "prueba") {
    texto = `Te ${faltan === 1 ? "queda" : "quedan"} ${plural(Math.max(faltan, 0), "día", "días")} de prueba.`;
    alerta = faltan <= 7;
  } else if (resumen.estado === "activa" && faltan <= 7) {
    texto = `Tu plan vence el ${formatoFecha(resumen.vence_el)}.`;
    alerta = true;
  } else if (resumen.estado === "gracia") {
    const quedan = Math.max(resumen.dias_gracia + faltan, 0);
    texto = `Tu plan venció el ${formatoFecha(resumen.vence_el)}; ${quedan === 1 ? "queda" : "quedan"} ${plural(quedan, "día", "días")} para pagar.`;
    alerta = true;
  } else if (resumen.estado === "solo_lectura") {
    texto = "Tu plan está vencido. Renueva para seguir.";
    alerta = true;
  } else {
    return null;
  }

  const enlace = (
    <Link href={ruta("/admin/plan")} className="ml-2 font-bold underline">
      Ver mi plan
    </Link>
  );

  return (
    <div className="mb-4">
      {alerta ? (
        <div role="status" className="flex items-start gap-3 rounded-lg border-l-4 border-alerta bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          <div className="flex-1">{texto}{enlace}</div>
        </div>
      ) : (
        <Aviso tipo="info">{texto}{enlace}</Aviso>
      )}
    </div>
  );
}

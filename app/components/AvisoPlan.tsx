"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useLiga } from "@/app/components/LigaContext";
import { Aviso } from "@/app/components/ui";
import { supabase } from "@/lib/supabase";
import { useModoApp } from "@/lib/modo-app";
import { diasEntre, enlaceWhatsApp, formatoFecha } from "@/lib/planes";
import type { AvisoLiga, ResumenPlan } from "@/lib/tipos-db";

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

const ES_DE_VENCIMIENTO = (a: AvisoLiga) => a.tipo.startsWith("prueba_") || a.tipo.startsWith("vence_");

/** Aviso del estado del plan para administradores. */
export default function AvisoPlan() {
  const { liga, ruta } = useLiga();
  // En la app: solo información neutral, sin pagos, renovaciones, WhatsApp ni precios.
  const modoApp = useModoApp();
  const [resumen, setResumen] = useState<ResumenPlan | null>(null);
  const [avisos, setAvisos] = useState<AvisoLiga[]>([]);
  const [whatsapp, setWhatsapp] = useState("");

  useEffect(() => {
    let vivo = true;
    supabase.rpc("resumen_plan", { p_liga: liga.id }).then(({ data, error }) => {
      if (vivo && !error && data) setResumen(data as ResumenPlan);
    });
    supabase.rpc("avisos_liga", { p_liga: liga.id }).then(({ data, error }) => {
      if (vivo && !error && Array.isArray(data)) setAvisos(data as AvisoLiga[]);
    });
    if (!modoApp) {
      supabase.rpc("datos_pago").then(({ data, error }) => {
        const numero = (data as { whatsapp?: string } | null)?.whatsapp;
        if (vivo && !error && numero) setWhatsapp(numero);
      });
    }
    return () => {
      vivo = false;
    };
  }, [liga.id, modoApp]);

  function entendido(lista: AvisoLiga[]) {
    setAvisos((actuales) => actuales.filter((a) => !lista.includes(a)));
    for (const a of lista) {
      // Las consultas de supabase-js solo se envían al esperarlas (then/await).
      supabase
        .rpc("marcar_aviso_leido", { p_liga: liga.id, p_tipo: a.tipo, p_clave: a.clave })
        .then(({ error }) => {
          if (error) console.error("No se pudo marcar el aviso como leído:", error);
        });
    }
  }

  if (!resumen || !resumen.vence_el) return null;
  const faltan = diasEntre(resumen.hoy, resumen.vence_el);
  const nombrePlan = resumen.plan?.nombre ?? "";
  const ligaNombre = liga.nombre;

  const botonWhatsApp = whatsapp && !modoApp ? (
    <a
      href={enlaceWhatsApp(whatsapp, `Hola, soy administrador(a) de ${ligaNombre}. Quiero renovar mi plan ${nombrePlan}.`)}
      target="_blank"
      rel="noopener noreferrer"
      className="ml-2 font-bold underline"
    >
      Escribir por WhatsApp
    </a>
  ) : null;

  const enlace = (
    <Link href={ruta("/admin/plan")} className="ml-2 font-bold underline">
      Ver mi plan
    </Link>
  );

  const tarjetas: ReactNode[] = [];

  if (modoApp) {
    // Texto neutral: estado y fecha de vencimiento, sin pedir pagar ni renovar.
    const texto =
      resumen.estado === "gracia" || resumen.estado === "solo_lectura"
        ? `Tu plan venció el ${formatoFecha(resumen.vence_el)}.`
        : faltan <= 7
          ? `Tu plan vence el ${formatoFecha(resumen.vence_el)}.`
          : "";
    if (!texto) return null;
    return (
      <div className="mb-4 space-y-2">
        <Aviso tipo="info">
          {texto}
          {enlace}
        </Aviso>
      </div>
    );
  }

  // Pagos: tarjetas descartables.
  for (const a of avisos) {
    const d = a.datos;
    let texto = "";
    if (a.tipo === "pago_confirmado") {
      texto = `Confirmamos tu pago. Tu plan ${d.plan ?? nombrePlan} está activo del ${formatoFecha(d.periodo_desde)} al ${formatoFecha(d.periodo_hasta)}.`;
    } else if (a.tipo === "pago_rechazado") {
      texto = `Tu pago no fue aceptado: ${d.motivo ?? "sin motivo indicado"}. Puedes registrar otro en Mi plan.`;
    } else {
      continue;
    }
    tarjetas.push(
      <Aviso key={`${a.tipo}-${a.clave}`} tipo={a.tipo === "pago_confirmado" ? "exito" : "error"}>
        {texto}
        <button type="button" onClick={() => entendido([a])} className="ml-2 min-h-11 font-bold underline">
          Entendido
        </button>
      </Aviso>
    );
  }

  let principal: ReactNode = null;

  if (resumen.estado === "gracia" || resumen.estado === "solo_lectura") {
    const texto =
      resumen.estado === "gracia"
        ? (() => {
            const quedan = Math.max(resumen.dias_gracia + faltan, 0);
            return `Tu plan venció el ${formatoFecha(resumen.vence_el)}; ${quedan === 1 ? "queda" : "quedan"} ${plural(quedan, "día", "días")} para pagar.`;
          })()
        : "Tu plan está vencido. Renueva para seguir.";
    principal = (
      <div role="status" className="flex items-start gap-3 rounded-lg border-l-4 border-alerta bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
        <div className="flex-1">{texto}{enlace}{botonWhatsApp}</div>
      </div>
    );
  } else if ((resumen.estado === "prueba" || resumen.estado === "activa") && faltan <= 7) {
    const familia = avisos.filter(ES_DE_VENCIMIENTO);
    const a = familia.find((x) => x.tipo.endsWith("_1")) ?? familia[0];
    if (a) {
      const d = a.datos;
      const fecha = formatoFecha(d.vence_el ?? resumen.vence_el);
      const n = d.faltan ?? faltan;
      let texto = "";
      if (a.tipo === "prueba_7") {
        texto = `Tu prueba gratis termina el ${fecha} (en ${plural(Math.max(n, 0), "día", "días")}). Elige un plan en Mi plan para seguir editando después.`;
      } else if (a.tipo === "prueba_1") {
        texto = `Tu prueba gratis termina ${n <= 0 ? "hoy" : "mañana"}.`;
      } else {
        texto = `Tu plan ${d.plan ?? nombrePlan} vence el ${fecha}.`;
        if (d.cancelada) texto += " No se renovará automáticamente; después la liga quedará en solo lectura.";
      }
      principal = (
        <div role="status" className="flex items-start gap-3 rounded-lg border-l-4 border-alerta bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          <div className="flex-1">
            {texto}{enlace}{botonWhatsApp}
            <button type="button" onClick={() => entendido(familia)} className="ml-2 min-h-11 font-bold underline">
              Entendido
            </button>
          </div>
        </div>
      );
    }
  } else if (resumen.estado === "prueba") {
    principal = (
      <Aviso tipo="info">
        {`Te ${faltan === 1 ? "queda" : "quedan"} ${plural(Math.max(faltan, 0), "día", "días")} de prueba.`}
        {enlace}
      </Aviso>
    );
  }

  if (!principal && tarjetas.length === 0) return null;

  return (
    <div className="mb-4 space-y-2">
      {principal}
      {tarjetas}
    </div>
  );
}

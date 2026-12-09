"use client";

import { useCallback, useEffect, useState } from "react";
import { Aviso, Boton } from "@/app/components/ui";
import { COLOR_ESTADO, ETIQUETA_ESTADO, enlaceWhatsApp, formatoFecha, normalizarTelefonoRD } from "@/lib/planes";
import type { VencimientoSemana } from "@/lib/tipos-db";

const NOMBRE_PLAN: Record<string, string> = {
  free_trial: "Prueba gratis",
  basico: "Básico",
  liga: "Liga",
  liga_pro: "Liga Pro",
};

const DIAS_GRACIA_DEFECTO = 7;

function sumarDias(fecha: string, dias: number) {
  const [a, m, d] = fecha.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

function textoWhatsApp(v: VencimientoSemana, diasGracia: number) {
  const contacto = v.contacto_nombre?.trim() || "";
  const plan = (v.plan_codigo && NOMBRE_PLAN[v.plan_codigo]) || "contratado";
  const inicio = `Hola${contacto ? ` ${contacto}` : ""}, te escribimos de Quinteto Pro. El plan ${plan} de ${v.nombre}`;
  if (v.estado === "gracia") {
    return `${inicio} venció el ${formatoFecha(v.vence_el)}; tienes hasta el ${formatoFecha(sumarDias(v.vence_el, diasGracia))} para renovar antes de que la liga quede en solo lectura.`;
  }
  if (v.estado === "solo_lectura") {
    return `${inicio}: la liga está en solo lectura desde el ${formatoFecha(v.vence_el)}. Al renovar vuelve a editar de inmediato.`;
  }
  return `${inicio} vence el ${formatoFecha(v.vence_el)}. Puedes renovarlo desde Mi plan en el panel.`;
}

/** Resumen de arriba del panel de plataforma: pagos pendientes y vencimientos de la semana. */
export default function VencimientosSemana({ pagosPendientes }: { pagosPendientes: number }) {
  const [filas, setFilas] = useState<VencimientoSemana[] | null>(null);
  const [diasGracia, setDiasGracia] = useState(DIAS_GRACIA_DEFECTO);
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    const respuesta = await fetch("/api/plataforma/avisos", { cache: "no-store" });
    const datos = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) return setError(datos.error ?? "No se pudieron cargar los vencimientos.");
    setFilas(datos.vencimientos ?? []);
    if (typeof datos.dias_gracia === "number") setDiasGracia(datos.dias_gracia);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial desde la API
    void cargar();
  }, [cargar]);

  async function enviar(v: VencimientoSemana) {
    setError("");
    window.open(enlaceWhatsApp(normalizarTelefonoRD(v.contacto_telefono), textoWhatsApp(v, diasGracia)), "_blank", "noopener,noreferrer");
    const respuesta = await fetch("/api/plataforma/avisos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ liga_id: v.liga_id, clave: v.vence_el.slice(0, 10) }),
    });
    if (!respuesta.ok) {
      const datos = await respuesta.json().catch(() => ({}));
      return setError(datos.error ?? "No se pudo marcar como enviado.");
    }
    setFilas((actuales) => actuales?.map((f) => (f.liga_id === v.liga_id ? { ...f, whatsapp_enviado: true } : f)) ?? null);
  }

  return (
    <section className="mt-6 rounded-2xl border border-linea bg-superficie p-5">
      <h2 className="text-xl font-extrabold text-tinta">Resumen de la semana</h2>
      <p className="mt-1 text-sm text-tenue">
        <strong className="text-tinta">{pagosPendientes}</strong> {pagosPendientes === 1 ? "pago pendiente" : "pagos pendientes"} de revisión.
      </p>
      {error && <div className="mt-3"><Aviso tipo="error">{error}</Aviso></div>}
      {filas && filas.length === 0 && <p className="mt-3 text-tenue">No hay vencimientos esta semana.</p>}
      {filas && filas.length > 0 && (
        <ul className="mt-3 divide-y divide-linea">
          {filas.map((v) => (
            <li key={v.liga_id} className="flex flex-col gap-2 py-3 md:flex-row md:items-center md:justify-between">
              <div className="text-sm">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-extrabold text-tinta">{v.nombre}</span>
                  <span className="text-tenue">{(v.plan_codigo && NOMBRE_PLAN[v.plan_codigo]) || "Sin plan"}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${COLOR_ESTADO[v.estado]}`}>
                    {ETIQUETA_ESTADO[v.estado]}
                  </span>
                </p>
                <p className="text-tenue">
                  {v.estado === "prueba" || v.estado === "activa" ? "Vence" : "Venció"} el {formatoFecha(v.vence_el)} ·{" "}
                  {v.contacto_nombre ?? "Sin contacto"}
                  {v.contacto_telefono ? ` · ${v.contacto_telefono}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {v.whatsapp_enviado && <span className="text-xs font-extrabold text-exito">Enviado</span>}
                <Boton variante="secundario" onClick={() => void enviar(v)}>WhatsApp</Boton>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

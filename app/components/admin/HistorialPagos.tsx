"use client";

import { useState } from "react";
import { Aviso, Boton, Tarjeta } from "@/app/components/ui";
import {
  COLOR_ESTADO_PAGO,
  ETIQUETA_ESTADO_PAGO,
  NOMBRE_METODO,
  formatoFecha,
  formatoPrecio,
} from "@/lib/planes";
import type { PagoBD, PlanBD } from "@/lib/tipos-db";

type Props = { ligaSlug: string; pagos: PagoBD[]; planes: PlanBD[] };

export default function HistorialPagos({ ligaSlug, pagos, planes }: Props) {
  const [abriendo, setAbriendo] = useState<string | null>(null);
  const [error, setError] = useState("");

  const nombrePlan = (codigo: string) => planes.find((p) => p.codigo === codigo)?.nombre ?? codigo;

  async function verComprobante(id: string) {
    setError("");
    setAbriendo(id);
    // Se abre la pestaña al instante (gesto del usuario) y luego se le pone la URL firmada.
    const ventana = window.open("", "_blank");
    const respuesta = await fetch(`/api/pagos?liga=${encodeURIComponent(ligaSlug)}&comprobante=${id}`, { cache: "no-store" });
    const cuerpo = await respuesta.json().catch(() => ({}));
    setAbriendo(null);
    if (!respuesta.ok || !cuerpo.url) {
      ventana?.close();
      return setError(cuerpo.error ?? "No se pudo abrir el comprobante.");
    }
    if (ventana) ventana.location.href = cuerpo.url;
    else window.location.assign(cuerpo.url);
  }

  return (
    <Tarjeta titulo="Historial de pagos">
      {error && <div className="mb-3"><Aviso tipo="error">{error}</Aviso></div>}
      {pagos.length === 0 ? (
        <p className="text-tenue">Todavía no has registrado pagos.</p>
      ) : (
        <ul className="space-y-3">
          {pagos.map((p) => (
            <li key={p.id} className="rounded-xl border border-linea p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-extrabold text-tinta">
                  {nombrePlan(p.plan_codigo)} · {p.ciclo === "anual" ? "Anual" : "Mensual"}
                </p>
                <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${COLOR_ESTADO_PAGO[p.estado]}`}>
                  {ETIQUETA_ESTADO_PAGO[p.estado]}
                </span>
              </div>
              <p className="mt-1 text-tinta">
                {formatoPrecio(p.estado === "confirmado" && p.monto_final_dop != null ? p.monto_final_dop : p.monto_dop)}
                {" · "}{NOMBRE_METODO[p.metodo] ?? p.metodo}
                {p.referencia ? ` · Ref. ${p.referencia}` : ""}
              </p>
              <p className="text-tenue">Comprobante del {formatoFecha(p.fecha_comprobante)}</p>
              {p.estado === "confirmado" && p.periodo_desde && p.periodo_hasta && (
                <p className="text-tenue">
                  Periodo: {formatoFecha(p.periodo_desde)} al {formatoFecha(p.periodo_hasta)}
                </p>
              )}
              {(p.estado === "rechazado" || p.estado === "anulado") && p.motivo_rechazo && (
                <p className="mt-1 font-semibold text-error">Motivo: {p.motivo_rechazo}</p>
              )}
              {p.comprobante_ruta && (
                <div className="mt-2">
                  <Boton
                    variante="secundario"
                    cargando={abriendo === p.id}
                    textoCargando="Abriendo…"
                    onClick={() => void verComprobante(p.id)}
                  >
                    Ver comprobante
                  </Boton>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Tarjeta>
  );
}

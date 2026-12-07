"use client";

import { useState } from "react";
import { Boton, Campo } from "@/app/components/ui";
import { formatoFecha } from "@/lib/planes";
import type { PlanBD, SuscripcionPlataforma } from "@/lib/tipos-db";
import type { EnviarAccion } from "./PagosPlataforma";

type Props = {
  ligaId: string;
  nombre: string;
  suscripcion: SuscripcionPlataforma | undefined;
  planes: PlanBD[];
  ocupado: boolean;
  enviar: EnviarAccion;
};

/** Ajustar la suscripción de una liga y cancelarla (o quitar la cancelación). */
export default function AccionesSuscripcion({ ligaId, nombre, suscripcion, planes, ocupado, enviar }: Props) {
  const [modo, setModo] = useState<"" | "ajustar" | "cancelar">("");
  const [plan, setPlan] = useState(suscripcion?.plan_codigo ?? "free_trial");
  const [ciclo, setCiclo] = useState<string>(suscripcion?.ciclo ?? "prueba");
  const [inicio, setInicio] = useState(suscripcion?.inicio_el ?? "");
  const [vence, setVence] = useState(suscripcion?.vence_el ?? "");
  const [motivo, setMotivo] = useState("");

  const cancelada = Boolean(suscripcion?.cancelada_en);

  function abrir(m: "ajustar" | "cancelar") {
    if (modo === m) return setModo("");
    setPlan(suscripcion?.plan_codigo ?? "free_trial");
    setCiclo(suscripcion?.ciclo ?? "prueba");
    setInicio(suscripcion?.inicio_el ?? "");
    setVence(suscripcion?.vence_el ?? "");
    setMotivo("");
    setModo(m);
  }

  async function ajustar() {
    if (!window.confirm(`¿Ajustar la suscripción de ${nombre}? Quedará registrado en la auditoría.`)) return;
    const ok = await enviar(
      { accion: "ajustar", liga_id: ligaId, plan_codigo: plan, ciclo, inicio, vence: ciclo === "cortesia" ? null : vence || null, motivo },
      `Suscripción de ${nombre} ajustada.`
    );
    if (ok) setModo("");
  }

  async function cancelar() {
    const texto = cancelada ? `¿Quitar la cancelación de ${nombre}?` : `¿Cancelar la suscripción de ${nombre}? Seguirá activa hasta su vencimiento.`;
    if (!window.confirm(texto)) return;
    const ok = await enviar(
      { accion: "cancelar", liga_id: ligaId, cancelar: !cancelada, motivo },
      cancelada ? `Cancelación de ${nombre} quitada.` : `Suscripción de ${nombre} cancelada.`
    );
    if (ok) setModo("");
  }

  return (
    <div className="md:basis-full">
      <div className="flex flex-wrap items-center gap-2">
        <Boton variante="secundario" disabled={ocupado} onClick={() => abrir("ajustar")}>Ajustar suscripción</Boton>
        {suscripcion && (
          <Boton variante="secundario" disabled={ocupado} onClick={() => abrir("cancelar")}>
            {cancelada ? "Quitar cancelación" : "Cancelar"}
          </Boton>
        )}
        {cancelada && suscripcion?.cancelada_en && (
          <span className="text-sm font-bold text-error">Cancelada el {formatoFecha(suscripcion.cancelada_en)}</span>
        )}
      </div>

      {modo === "ajustar" && (
        <div className="mt-3 space-y-3 rounded-xl border border-linea p-4">
          <div className="grid gap-3 md:grid-cols-2">
            <Campo como="select" etiqueta="Plan" value={plan} onChange={(e) => setPlan(e.target.value)}>
              {planes.map((p) => <option key={p.codigo} value={p.codigo}>{p.nombre}</option>)}
            </Campo>
            <Campo como="select" etiqueta="Ciclo" value={ciclo} onChange={(e) => setCiclo(e.target.value)}>
              <option value="prueba">Prueba</option>
              <option value="mensual">Mensual</option>
              <option value="anual">Anual</option>
              <option value="cortesia">Cortesía</option>
            </Campo>
            <Campo etiqueta="Inicio" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
            {ciclo !== "cortesia" && (
              <Campo etiqueta="Vence" type="date" value={vence} onChange={(e) => setVence(e.target.value)} />
            )}
          </div>
          <Campo etiqueta="Motivo (obligatorio)" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} />
          <Boton disabled={ocupado || !motivo.trim() || !inicio || (ciclo !== "cortesia" && !vence)} onClick={() => void ajustar()}>
            Guardar ajuste
          </Boton>
        </div>
      )}

      {modo === "cancelar" && (
        <div className="mt-3 flex flex-col gap-3 rounded-xl border border-linea p-4 md:flex-row md:items-end">
          <div className="flex-1">
            <Campo etiqueta="Motivo (obligatorio)" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} />
          </div>
          <Boton variante={cancelada ? "primario" : "peligro"} disabled={ocupado || !motivo.trim()} onClick={() => void cancelar()}>
            {cancelada ? "Quitar cancelación" : "Cancelar suscripción"}
          </Boton>
        </div>
      )}
    </div>
  );
}

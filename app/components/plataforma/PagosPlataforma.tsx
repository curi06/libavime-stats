"use client";

import { useState } from "react";
import { Aviso, Boton, Campo } from "@/app/components/ui";
import {
  COLOR_ESTADO_PAGO,
  ETIQUETA_ESTADO_PAGO,
  NOMBRE_METODO,
  diasEntre,
  formatoFecha,
  formatoPrecio,
  hoyRD,
  precioDePlan,
} from "@/lib/planes";
import type { PagoPlataforma, PlanBD } from "@/lib/tipos-db";

export type EnviarAccion = (cuerpo: Record<string, unknown>, exito: string) => Promise<boolean>;

type LigaOpcion = { id: string; nombre: string };

type Props = {
  pendientes: PagoPlataforma[];
  historial: PagoPlataforma[];
  planes: PlanBD[];
  ligas: LigaOpcion[];
  ocupado: boolean;
  enviar: EnviarAccion;
  verComprobante: (pagoId: string) => void;
};

const PLANES_PAGABLES = ["basico", "liga", "liga_pro"];

export default function PagosPlataforma({ pendientes, historial, planes, ligas, ocupado, enviar, verComprobante }: Props) {
  const nombrePlan = (codigo: string | null) => planes.find((p) => p.codigo === codigo)?.nombre ?? codigo ?? "—";

  return (
    <section className="mt-10">
      <h2 className="text-xl font-extrabold text-tinta">Pagos pendientes ({pendientes.length})</h2>
      {pendientes.length === 0 && <p className="mt-3 text-tenue">No hay pagos pendientes.</p>}
      <div className="mt-3 space-y-4">
        {pendientes.map((p) => (
          <PagoPendiente
            key={p.id}
            pago={p}
            planes={planes}
            nombrePlan={nombrePlan}
            ocupado={ocupado}
            enviar={enviar}
            verComprobante={verComprobante}
          />
        ))}
      </div>

      <FormularioDirecto planes={planes} ligas={ligas} ocupado={ocupado} enviar={enviar} />

      <h3 className="mt-8 text-lg font-extrabold text-tinta">Historial de pagos</h3>
      {historial.length === 0 && <p className="mt-3 text-tenue">Todavía no hay pagos revisados.</p>}
      <ul className="mt-3 divide-y divide-linea overflow-hidden rounded-2xl border border-linea bg-superficie">
        {historial.map((p) => (
          <FilaHistorial
            key={p.id}
            pago={p}
            nombrePlan={nombrePlan}
            ocupado={ocupado}
            enviar={enviar}
            verComprobante={verComprobante}
          />
        ))}
      </ul>
    </section>
  );
}

function PagoPendiente({
  pago, planes, nombrePlan, ocupado, enviar, verComprobante,
}: {
  pago: PagoPlataforma;
  planes: PlanBD[];
  nombrePlan: (c: string | null) => string;
  ocupado: boolean;
  enviar: EnviarAccion;
  verComprobante: (id: string) => void;
}) {
  const [monto, setMonto] = useState(String(pago.monto_dop));
  const [fecha, setFecha] = useState(pago.fecha_comprobante);
  const [notas, setNotas] = useState("");
  const [rechazando, setRechazando] = useState(false);
  const [motivo, setMotivo] = useState("");

  const difiere = Number(pago.monto_dop) !== Number(pago.monto_esperado_dop);

  // Crédito (Decisión 7): plan distinto al actual, suscripción mensual o anual sin vencer.
  const hoy = hoyRD();
  const planActual = planes.find((p) => p.codigo === pago.suscripcion_plan);
  let credito = 0;
  let diasRestantes = 0;
  if (
    pago.suscripcion_plan &&
    pago.suscripcion_plan !== pago.plan_codigo &&
    (pago.suscripcion_ciclo === "mensual" || pago.suscripcion_ciclo === "anual") &&
    pago.suscripcion_vence_el &&
    pago.suscripcion_vence_el >= hoy
  ) {
    diasRestantes = diasEntre(hoy, pago.suscripcion_vence_el);
    const precio = precioDePlan(planActual, pago.suscripcion_ciclo) ?? 0;
    credito = Math.round(diasRestantes * (precio / (pago.suscripcion_ciclo === "anual" ? 365 : 30)));
  }

  async function confirmar() {
    const final = Number(monto);
    if (!Number.isFinite(final) || final < 0) return;
    if (!window.confirm(`¿Confirmar el pago de ${pago.liga_nombre} por ${formatoPrecio(final)}? El plan cambiará de inmediato.`)) return;
    await enviar(
      { accion: "confirmar", pago_id: pago.id, monto_final: final, fecha_pago_validada: fecha, notas },
      `Pago de ${pago.liga_nombre} confirmado.`
    );
  }

  async function rechazar() {
    if (!motivo.trim()) return;
    if (!window.confirm(`¿Rechazar el pago de ${pago.liga_nombre}?`)) return;
    const ok = await enviar({ accion: "rechazar", pago_id: pago.id, motivo }, `Pago de ${pago.liga_nombre} rechazado.`);
    if (ok) setRechazando(false);
  }

  return (
    <article className="rounded-2xl border border-linea bg-superficie p-6">
      <div className="flex flex-col justify-between gap-2 md:flex-row">
        <div>
          <p className="text-xl font-extrabold text-tinta">{pago.liga_nombre}</p>
          <p className="text-sm text-tenue">
            {nombrePlan(pago.plan_codigo)} · {pago.ciclo === "anual" ? "Anual" : "Mensual"} · {NOMBRE_METODO[pago.metodo] ?? pago.metodo}
            {pago.referencia ? ` · Ref. ${pago.referencia}` : ""}
          </p>
          <p className="text-sm text-tenue">
            Comprobante del {formatoFecha(pago.fecha_comprobante)} · registrado el {formatoFecha(pago.registrado_en)}
          </p>
        </div>
        <div className="text-sm text-tinta md:text-right">
          <p>Declarado: <strong>{formatoPrecio(pago.monto_dop)}</strong></p>
          <p>Esperado: <strong>{formatoPrecio(pago.monto_esperado_dop)}</strong></p>
        </div>
      </div>

      {difiere && (
        <div className="mt-3">
          <Aviso tipo="error">
            El monto declarado ({formatoPrecio(pago.monto_dop)}) no coincide con el esperado ({formatoPrecio(pago.monto_esperado_dop)}).
          </Aviso>
        </div>
      )}

      {pago.comprobante_ruta && (
        <div className="mt-3">
          <Boton variante="secundario" onClick={() => verComprobante(pago.id)}>Ver comprobante</Boton>
        </div>
      )}

      {credito > 0 && (
        <div className="mt-3 rounded-xl bg-fondo p-3 text-sm text-tinta">
          <p>
            Plan actual: <strong>{nombrePlan(pago.suscripcion_plan)}</strong> ({pago.suscripcion_ciclo}) hasta el{" "}
            {formatoFecha(pago.suscripcion_vence_el)}: quedan {diasRestantes} días.
          </p>
          <p>
            Crédito propuesto: <strong>{formatoPrecio(credito)}</strong>
          </p>
          <div className="mt-2">
            <Boton
              variante="secundario"
              onClick={() => setMonto(String(Math.max(0, Number(pago.monto_esperado_dop) - credito)))}
            >
              Aplicar crédito
            </Boton>
          </div>
        </div>
      )}

      <div className="mt-4 grid gap-3 md:grid-cols-3">
        <Campo
          etiqueta="Monto final (RD$)"
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          value={monto}
          onChange={(e) => setMonto(e.target.value)}
        />
        <Campo
          etiqueta="Fecha de pago validada"
          type="date"
          max={hoy}
          value={fecha}
          onChange={(e) => setFecha(e.target.value)}
        />
        <Campo etiqueta="Notas" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={1000} />
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <Boton disabled={ocupado || !fecha || monto === ""} onClick={() => void confirmar()} className="bg-exito! text-white!">
          Confirmar pago
        </Boton>
        <Boton variante="secundario" disabled={ocupado} onClick={() => setRechazando((r) => !r)} className="text-error!">
          Rechazar
        </Boton>
      </div>

      {rechazando && (
        <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-end">
          <div className="flex-1">
            <Campo etiqueta="Motivo del rechazo (obligatorio)" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} />
          </div>
          <Boton variante="peligro" disabled={ocupado || !motivo.trim()} onClick={() => void rechazar()}>
            Rechazar pago
          </Boton>
        </div>
      )}
    </article>
  );
}

function FilaHistorial({
  pago, nombrePlan, ocupado, enviar, verComprobante,
}: {
  pago: PagoPlataforma;
  nombrePlan: (c: string | null) => string;
  ocupado: boolean;
  enviar: EnviarAccion;
  verComprobante: (id: string) => void;
}) {
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState("");

  async function anular() {
    if (!motivo.trim()) return;
    if (!window.confirm(`¿Anular el pago de ${pago.liga_nombre}? Se revertirá el periodo que dio.`)) return;
    const ok = await enviar({ accion: "anular", pago_id: pago.id, motivo }, `Pago de ${pago.liga_nombre} anulado.`);
    if (ok) setAnulando(false);
  }

  return (
    <li className="p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-extrabold text-tinta">
          {pago.liga_nombre} · {nombrePlan(pago.plan_codigo)} · {pago.ciclo === "anual" ? "Anual" : "Mensual"}
        </p>
        <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${COLOR_ESTADO_PAGO[pago.estado]}`}>
          {ETIQUETA_ESTADO_PAGO[pago.estado]}
        </span>
      </div>
      <p className="text-tenue">
        {formatoPrecio(pago.estado === "confirmado" && pago.monto_final_dop != null ? pago.monto_final_dop : pago.monto_dop)} ·{" "}
        {NOMBRE_METODO[pago.metodo] ?? pago.metodo} · {formatoFecha(pago.fecha_comprobante)}
        {pago.periodo_desde && pago.periodo_hasta
          ? ` · periodo ${formatoFecha(pago.periodo_desde)} al ${formatoFecha(pago.periodo_hasta)}`
          : ""}
      </p>
      {pago.motivo_rechazo && <p className="font-semibold text-error">Motivo: {pago.motivo_rechazo}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {pago.comprobante_ruta && (
          <Boton variante="secundario" onClick={() => verComprobante(pago.id)}>Ver comprobante</Boton>
        )}
        {pago.estado === "confirmado" && (
          <Boton variante="secundario" disabled={ocupado} onClick={() => setAnulando((a) => !a)} className="text-error!">
            Anular
          </Boton>
        )}
      </div>
      {anulando && (
        <div className="mt-3 flex flex-col gap-3 md:flex-row md:items-end">
          <div className="flex-1">
            <Campo etiqueta="Motivo de la anulación (obligatorio)" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} />
          </div>
          <Boton variante="peligro" disabled={ocupado || !motivo.trim()} onClick={() => void anular()}>
            Anular pago
          </Boton>
        </div>
      )}
    </li>
  );
}

function FormularioDirecto({
  planes, ligas, ocupado, enviar,
}: { planes: PlanBD[]; ligas: LigaOpcion[]; ocupado: boolean; enviar: EnviarAccion }) {
  const pagables = planes.filter((p) => PLANES_PAGABLES.includes(p.codigo));
  const [abierto, setAbierto] = useState(false);
  const [liga, setLiga] = useState("");
  const [plan, setPlan] = useState("basico");
  const [ciclo, setCiclo] = useState("mensual");
  const [monto, setMonto] = useState("");
  const [metodo, setMetodo] = useState("efectivo");
  const [referencia, setReferencia] = useState("");
  const [fecha, setFecha] = useState(hoyRD());
  const [notas, setNotas] = useState("");

  const sugerir = (p: string, c: string) => {
    const precio = precioDePlan(planes.find((x) => x.codigo === p), c);
    setMonto(precio != null ? String(precio) : "");
  };

  async function registrar(e: React.FormEvent) {
    e.preventDefault();
    const nombre = ligas.find((l) => l.id === liga)?.nombre ?? "la liga";
    if (!window.confirm(`¿Registrar un pago directo de ${formatoPrecio(Number(monto))} para ${nombre}? Se confirma de inmediato.`)) return;
    const ok = await enviar(
      { accion: "directo", liga_id: liga, plan_codigo: plan, ciclo, monto: Number(monto), metodo, referencia, fecha_pago: fecha, notas },
      `Pago directo de ${nombre} registrado.`
    );
    if (ok) {
      setReferencia("");
      setNotas("");
      setAbierto(false);
    }
  }

  if (!abierto) {
    return (
      <div className="mt-6">
        <Boton variante="secundario" onClick={() => setAbierto(true)}>Registrar pago directo</Boton>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void registrar(e)} className="mt-6 space-y-4 rounded-2xl border border-linea bg-superficie p-6">
      <h3 className="text-lg font-extrabold text-tinta">Registrar pago directo</h3>
      <p className="text-sm text-tenue">Para pagos recibidos por otra vía. Nace confirmado y cambia el plan de inmediato.</p>
      <div className="grid gap-3 md:grid-cols-2">
        <Campo como="select" etiqueta="Liga" value={liga} onChange={(e) => setLiga(e.target.value)} required>
          <option value="">Elige una liga…</option>
          {ligas.map((l) => <option key={l.id} value={l.id}>{l.nombre}</option>)}
        </Campo>
        <Campo como="select" etiqueta="Plan" value={plan} onChange={(e) => { setPlan(e.target.value); sugerir(e.target.value, ciclo); }}>
          {pagables.map((p) => <option key={p.codigo} value={p.codigo}>{p.nombre}</option>)}
        </Campo>
        <Campo como="select" etiqueta="Ciclo" value={ciclo} onChange={(e) => { setCiclo(e.target.value); sugerir(plan, e.target.value); }}>
          <option value="mensual">Mensual</option>
          <option value="anual">Anual</option>
        </Campo>
        <Campo etiqueta="Monto (RD$)" type="number" inputMode="decimal" min="0.01" step="0.01" value={monto} onChange={(e) => setMonto(e.target.value)} required />
        <Campo como="select" etiqueta="Método" value={metodo} onChange={(e) => setMetodo(e.target.value)}>
          {Object.entries(NOMBRE_METODO).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
        </Campo>
        <Campo etiqueta="Referencia" value={referencia} onChange={(e) => setReferencia(e.target.value)} maxLength={120} />
        <Campo etiqueta="Fecha del pago" type="date" max={hoyRD()} value={fecha} onChange={(e) => setFecha(e.target.value)} required />
        <Campo etiqueta="Notas" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={1000} />
      </div>
      <div className="flex gap-3">
        <Boton type="submit" disabled={ocupado || !liga || !monto || !fecha}>Registrar pago</Boton>
        <Boton variante="secundario" onClick={() => setAbierto(false)}>Cancelar</Boton>
      </div>
    </form>
  );
}

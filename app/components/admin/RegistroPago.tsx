"use client";

import { useState } from "react";
import { Aviso, Boton, Campo, Tarjeta } from "@/app/components/ui";
import { NOMBRE_METODO, hoyRD, precioDePlan } from "@/lib/planes";
import type { PlanBD } from "@/lib/tipos-db";

const PLANES_PAGABLES = ["basico", "liga", "liga_pro"];
const MAX_BYTES = 5 * 1024 * 1024;

type Props = {
  ligaSlug: string;
  planes: PlanBD[];
  onRegistrado: () => void;
};

export default function RegistroPago({ ligaSlug, planes, onRegistrado }: Props) {
  const pagables = planes.filter((p) => PLANES_PAGABLES.includes(p.codigo));
  const [plan, setPlan] = useState(pagables[0]?.codigo ?? "basico");
  const [ciclo, setCiclo] = useState<"mensual" | "anual">("mensual");
  const [monto, setMonto] = useState<string>(() => String(precioDePlan(pagables[0], "mensual") ?? ""));
  const [metodo, setMetodo] = useState("transferencia");
  const [referencia, setReferencia] = useState("");
  const [fecha, setFecha] = useState(hoyRD());
  const [archivo, setArchivo] = useState<File | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [exito, setExito] = useState("");

  function sugerirMonto(p: string, c: string) {
    const precio = precioDePlan(planes.find((x) => x.codigo === p), c);
    setMonto(precio != null ? String(precio) : "");
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setExito("");
    if (!archivo) return setError("Adjunta el comprobante de pago.");
    if (archivo.size > MAX_BYTES) return setError("El comprobante supera los 5 MB.");
    if (!(Number(monto) > 0)) return setError("Escribe el monto pagado.");
    if (fecha > hoyRD()) return setError("La fecha del pago no puede ser futura.");

    const datos = new FormData();
    datos.set("liga", ligaSlug);
    datos.set("plan_codigo", plan);
    datos.set("ciclo", ciclo);
    datos.set("monto_dop", monto);
    datos.set("metodo", metodo);
    datos.set("referencia", referencia);
    datos.set("fecha_comprobante", fecha);
    datos.set("archivo", archivo);

    setEnviando(true);
    const respuesta = await fetch("/api/pagos", { method: "POST", body: datos });
    const cuerpo = await respuesta.json().catch(() => ({}));
    setEnviando(false);
    if (!respuesta.ok) return setError(cuerpo.error ?? "No se pudo registrar el pago.");

    setExito("Pago registrado. Quedó pendiente de revisión.");
    setReferencia("");
    setArchivo(null);
    setInputKey((k) => k + 1);
    onRegistrado();
  }

  return (
    <Tarjeta titulo="Registrar un pago">
      <form onSubmit={(e) => void enviar(e)} className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <Campo
            como="select"
            etiqueta="Plan pagado"
            value={plan}
            onChange={(e) => {
              setPlan(e.target.value);
              sugerirMonto(e.target.value, ciclo);
            }}
          >
            {pagables.map((p) => (
              <option key={p.codigo} value={p.codigo}>{p.nombre}</option>
            ))}
          </Campo>
          <Campo
            como="select"
            etiqueta="Ciclo"
            value={ciclo}
            onChange={(e) => {
              const c = e.target.value as "mensual" | "anual";
              setCiclo(c);
              sugerirMonto(plan, c);
            }}
          >
            <option value="mensual">Mensual</option>
            <option value="anual">Anual</option>
          </Campo>
          <Campo
            etiqueta="Monto pagado (RD$)"
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
            required
          />
          <Campo como="select" etiqueta="Método de pago" value={metodo} onChange={(e) => setMetodo(e.target.value)}>
            {Object.entries(NOMBRE_METODO).map(([codigo, nombre]) => (
              <option key={codigo} value={codigo}>{nombre}</option>
            ))}
          </Campo>
          <Campo
            etiqueta="Referencia"
            ayuda="Número de transferencia o de comprobante (opcional)."
            value={referencia}
            onChange={(e) => setReferencia(e.target.value)}
            maxLength={120}
          />
          <Campo
            etiqueta="Fecha del comprobante"
            type="date"
            value={fecha}
            max={hoyRD()}
            onChange={(e) => setFecha(e.target.value)}
            required
          />
        </div>
        <Campo
          key={inputKey}
          etiqueta="Comprobante"
          ayuda="Imagen JPG, PNG o WebP, o PDF. Máximo 5 MB."
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
          required
        />
        <p className="text-sm text-tenue">
          Tu pago quedará pendiente hasta que Quinteto Pro lo confirme. El plan cambia al confirmarse.
        </p>
        {error && <Aviso tipo="error">{error}</Aviso>}
        {exito && <Aviso tipo="exito">{exito}</Aviso>}
        <Boton type="submit" cargando={enviando} textoCargando="Enviando…">
          Registrar pago
        </Boton>
      </form>
    </Tarjeta>
  );
}

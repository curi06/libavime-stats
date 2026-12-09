"use client";

import { Trash2 } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useLiga } from "@/app/components/LigaContext";
import { useRol } from "@/app/components/admin/RolContext";
import NavTesoreria from "@/app/components/tesoreria/NavTesoreria";
import { Aviso, Boton, Campo, Tarjeta, TituloPagina } from "@/app/components/ui";
import { temporadaActivaDe } from "@/lib/liga";
import { traerTodo } from "@/lib/paginar";
import { traducirErrorPlan } from "@/lib/planes";
import { supabase } from "@/lib/supabase";
import { estadoCuota, fechaCorta, fechaHoyLiga, formatoDinero, METODOS_PAGO, puedeEscribir, puedeVer } from "@/lib/tesoreria";
import type { AdminCuentaBD, AdminCuotaBD, AdminIntegranteBD, AdminPagoBD } from "@/lib/tipos-db";

type Mensaje = { tipo: "exito" | "error"; texto: string } | null;
type Errores = Partial<Record<"cuota" | "cuenta" | "fecha" | "monto", string>>;
type Integrante = Pick<AdminIntegranteBD, "id" | "nombre" | "apellido">;

const nombreDe = (i: Integrante) => `${i.nombre} ${i.apellido || ""}`.trim();

export default function PagosPage() {
  const { liga, temporadas } = useLiga();
  const { rolTesoreria } = useRol();
  const ver = puedeVer(rolTesoreria, "finanzas");
  const escribir = puedeEscribir(rolTesoreria, "finanzas");

  const [temporadaId, setTemporadaId] = useState<number | null>(() => temporadaActivaDe(temporadas)?.id ?? null);
  const [cuotas, setCuotas] = useState<AdminCuotaBD[]>([]);
  const [pagos, setPagos] = useState<AdminPagoBD[]>([]);
  const [cuentas, setCuentas] = useState<AdminCuentaBD[]>([]);
  const [integrantes, setIntegrantes] = useState<Integrante[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<Mensaje>(null);

  const [filtroCuenta, setFiltroCuenta] = useState("");
  const [busqueda, setBusqueda] = useState("");

  const [cuotaId, setCuotaId] = useState("");
  const [cuentaId, setCuentaId] = useState("");
  const [fecha, setFecha] = useState(() => fechaHoyLiga());
  const [monto, setMonto] = useState("");
  const [metodoPago, setMetodoPago] = useState<string>("Efectivo");
  const [referencia, setReferencia] = useState("");
  const [observacion, setObservacion] = useState("");
  const [errores, setErrores] = useState<Errores>({});
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    const id = liga.id;
    const [c, p, u, n] = await Promise.all([
      temporadaId
        ? traerTodo<AdminCuotaBD>((d, h) =>
            supabase
              .from("admin_cuotas")
              .select("*")
              .eq("liga_id", id)
              .eq("temporada_id", temporadaId)
              .order("fecha_vencimiento", { ascending: true })
              .order("id", { ascending: true })
              .range(d, h)
          )
        : Promise.resolve({ data: [] as AdminCuotaBD[], error: null }),
      traerTodo<AdminPagoBD>((d, h) =>
        supabase
          .from("admin_pagos")
          .select("*")
          .eq("liga_id", id)
          .order("fecha", { ascending: false })
          .order("id", { ascending: false })
          .range(d, h)
      ),
      supabase.from("admin_cuentas").select("*").eq("liga_id", id).order("nombre").order("id"),
      traerTodo<Integrante>((d, h) =>
        supabase.from("admin_integrantes").select("id, nombre, apellido").eq("liga_id", id).order("nombre").order("id").range(d, h)
      ),
    ]);
    const fallo = [c, p, u, n].find((r) => r.error)?.error;
    if (fallo) {
      console.error("Error cargando los pagos:", fallo);
      setMensaje({ tipo: "error", texto: "No se pudieron cargar todos los datos de los pagos." });
    }
    setCuotas(c.data ?? []);
    setPagos(p.data ?? []);
    setCuentas((u.data as AdminCuentaBD[] | null) ?? []);
    setIntegrantes(n.data ?? []);
    setCargando(false);
  }, [liga.id, temporadaId]);

  useEffect(() => {
    if (!ver) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial desde la API
    void cargar();
  }, [ver, cargar]);

  const cuotaPorId = useMemo(() => new Map(cuotas.map((c) => [c.id, c])), [cuotas]);
  // Solo los pagos de las cuotas de la temporada seleccionada.
  const pagosT = useMemo(() => pagos.filter((p) => cuotaPorId.has(p.cuota_id)), [pagos, cuotaPorId]);
  const pagadoPorCuota = useMemo(() => {
    const m = new Map<number, number>();
    pagosT.forEach((p) => m.set(p.cuota_id, (m.get(p.cuota_id) || 0) + Number(p.monto || 0)));
    return m;
  }, [pagosT]);

  const nombreIntegrante = (id: number | null) => {
    const i = integrantes.find((x) => x.id === id);
    return i ? nombreDe(i) : "—";
  };
  const nombreCuenta = (id: number | null) => cuentas.find((c) => c.id === id)?.nombre ?? "—";
  const saldoDe = (c: AdminCuotaBD) => Math.max(Number(c.monto || 0) - (pagadoPorCuota.get(c.id) || 0), 0);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return pagosT.filter((p) => {
      if (filtroCuenta && p.cuenta_id !== Number(filtroCuenta)) return false;
      if (!q) return true;
      const c = cuotaPorId.get(p.cuota_id);
      const i = integrantes.find((x) => x.id === c?.integrante_id);
      return `${i ? nombreDe(i) : ""} ${c?.nombre ?? ""} ${p.referencia ?? ""}`.toLowerCase().includes(q);
    });
  }, [pagosT, cuotaPorId, integrantes, filtroCuenta, busqueda]);
  const total = filtrados.reduce((t, p) => t + Number(p.monto || 0), 0);

  function limpiar() {
    setCuotaId("");
    setCuentaId("");
    setFecha(fechaHoyLiga());
    setMonto("");
    setMetodoPago("Efectivo");
    setReferencia("");
    setObservacion("");
    setErrores({});
  }

  async function actualizarEstado(cuota: AdminCuotaBD, pagado: number) {
    const estado = estadoCuota(Number(cuota.monto || 0), pagado, cuota.estado);
    if (estado === cuota.estado) return null;
    const { error } = await supabase.from("admin_cuotas").update({ estado }).eq("id", cuota.id).eq("liga_id", liga.id);
    return error;
  }

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    setMensaje(null);
    const montoNum = Number(monto);
    const cuota = cuotaId ? cuotaPorId.get(Number(cuotaId)) : undefined;
    const nuevos: Errores = {};
    if (!cuota) nuevos.cuota = "Selecciona una cuota.";
    if (!cuentaId) nuevos.cuenta = "Selecciona la cuenta donde entró el dinero.";
    if (!fecha) nuevos.fecha = "Selecciona la fecha del pago.";
    if (!monto || !Number.isFinite(montoNum) || montoNum <= 0) nuevos.monto = "El monto debe ser mayor que cero.";
    else if (cuota && montoNum > saldoDe(cuota) + 0.001) {
      nuevos.monto = `El pago no puede superar el saldo pendiente de ${formatoDinero(saldoDe(cuota))}.`;
    }
    setErrores(nuevos);
    if (Object.keys(nuevos).length > 0 || !cuota) return;

    setGuardando(true);
    const { error } = await supabase.from("admin_pagos").insert({
      cuota_id: cuota.id,
      cuenta_id: Number(cuentaId),
      fecha,
      monto: montoNum,
      metodo_pago: metodoPago,
      referencia: referencia.trim() || null,
      observacion: observacion.trim() || null,
      liga_id: liga.id,
    });
    if (error) {
      setGuardando(false);
      console.error(error);
      setMensaje({ tipo: "error", texto: traducirErrorPlan(error) });
      return;
    }
    const pagado = (pagadoPorCuota.get(cuota.id) || 0) + montoNum;
    const errEstado = await actualizarEstado(cuota, pagado);
    setGuardando(false);
    if (errEstado) {
      console.error(errEstado);
      setMensaje({
        tipo: "error",
        texto: "El pago se registró, pero no se pudo actualizar el estado de la cuota. Revisa la cuota en Cuotas.",
      });
    } else {
      const saldo = Math.max(Number(cuota.monto || 0) - pagado, 0);
      setMensaje({
        tipo: "exito",
        texto: saldo <= 0 ? "Pago registrado. La cuota está pagada." : `Pago registrado. Saldo pendiente: ${formatoDinero(saldo)}.`,
      });
    }
    limpiar();
    await cargar();
  }

  async function borrar(p: AdminPagoBD) {
    const cuota = cuotaPorId.get(p.cuota_id);
    if (!window.confirm(`¿Eliminar el pago de ${formatoDinero(p.monto)} del ${fechaCorta(p.fecha)}? Esta acción no se puede deshacer.`)) return;
    setMensaje(null);
    const { error } = await supabase.from("admin_pagos").delete().eq("id", p.id).eq("liga_id", liga.id);
    if (error) {
      console.error(error);
      setMensaje({ tipo: "error", texto: traducirErrorPlan(error) });
      return;
    }
    if (cuota) {
      const restante = (pagadoPorCuota.get(cuota.id) || 0) - Number(p.monto || 0);
      const errEstado = await actualizarEstado(cuota, Math.max(restante, 0));
      if (errEstado) {
        console.error(errEstado);
        setMensaje({
          tipo: "error",
          texto: "El pago se eliminó, pero no se pudo actualizar el estado de la cuota. Revisa la cuota en Cuotas.",
        });
        await cargar();
        return;
      }
    }
    setMensaje({ tipo: "exito", texto: "Pago eliminado." });
    await cargar();
  }

  if (!ver) {
    return (
      <div className="mx-auto max-w-4xl">
        <TituloPagina>Pagos</TituloPagina>
        <NavTesoreria />
        <Aviso tipo="info">Tu rol no tiene acceso a las finanzas de la tesorería.</Aviso>
      </div>
    );
  }

  const cuotasConSaldo = cuotas.filter((c) => c.estado !== "Cancelada" && saldoDe(c) > 0);
  const cuentasForm = cuentas.filter((c) => c.activa);
  const cuotaElegida = cuotaId ? cuotaPorId.get(Number(cuotaId)) : undefined;

  return (
    <div className="mx-auto max-w-6xl">
      <TituloPagina
        subtitulo="Pagos de las cuotas, por temporada"
        acciones={
          temporadas.length > 0 && (
            <Campo
              etiqueta="Temporada"
              como="select"
              value={temporadaId ?? ""}
              onChange={(e) => {
                setTemporadaId(Number(e.target.value));
                limpiar();
              }}
            >
              {temporadas.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre}
                  {t.activa ? " (activa)" : ""}
                </option>
              ))}
            </Campo>
          )
        }
      >
        Pagos
      </TituloPagina>
      <NavTesoreria />

      {mensaje && (
        <div className="mb-4">
          <Aviso tipo={mensaje.tipo} onCerrar={() => setMensaje(null)}>
            {mensaje.texto}
          </Aviso>
        </div>
      )}

      {temporadas.length === 0 && (
        <div className="mb-4">
          <Aviso tipo="info">Esta liga todavía no tiene temporadas. Crea una para registrar pagos.</Aviso>
        </div>
      )}

      <div className="space-y-6">
        {escribir && temporadaId && (
          <Tarjeta titulo="Registrar pago">
            <form onSubmit={guardar} noValidate className="grid gap-4 md:grid-cols-3">
              <div className="md:col-span-2">
                <Campo
                  etiqueta="Cuota"
                  como="select"
                  value={cuotaId}
                  onChange={(e) => setCuotaId(e.target.value)}
                  error={errores.cuota}
                  ayuda={cuotasConSaldo.length === 0 && !cargando ? "No hay cuotas con saldo pendiente en esta temporada." : undefined}
                >
                  <option value="">Selecciona una cuota</option>
                  {cuotasConSaldo.map((c) => (
                    <option key={c.id} value={c.id}>
                      {nombreIntegrante(c.integrante_id)} · {c.nombre} · saldo {formatoDinero(saldoDe(c))}
                    </option>
                  ))}
                </Campo>
              </div>
              <Campo
                etiqueta="Cuenta"
                como="select"
                value={cuentaId}
                onChange={(e) => setCuentaId(e.target.value)}
                error={errores.cuenta}
              >
                <option value="">Selecciona una cuenta</option>
                {cuentasForm.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </Campo>
              <Campo etiqueta="Fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} error={errores.fecha} />
              <Campo
                etiqueta="Monto (RD$)"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
                placeholder="0.00"
                error={errores.monto}
                ayuda={cuotaElegida ? `Saldo pendiente: ${formatoDinero(saldoDe(cuotaElegida))}` : undefined}
              />
              <Campo etiqueta="Método de pago" como="select" value={metodoPago} onChange={(e) => setMetodoPago(e.target.value)}>
                {METODOS_PAGO.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Campo>
              <Campo
                etiqueta="Referencia (opcional)"
                value={referencia}
                onChange={(e) => setReferencia(e.target.value)}
                placeholder="N.º de transferencia o recibo"
              />
              <div className="md:col-span-2">
                <Campo
                  etiqueta="Observación (opcional)"
                  como="textarea"
                  rows={2}
                  value={observacion}
                  onChange={(e) => setObservacion(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-2 md:col-span-3">
                <Boton type="submit" cargando={guardando}>
                  Registrar pago
                </Boton>
              </div>
            </form>
          </Tarjeta>
        )}

        <Tarjeta titulo="Pagos de la temporada">
          <div className="mb-4 grid gap-3 sm:grid-cols-2 md:max-w-xl">
            <Campo etiqueta="Filtrar por cuenta" como="select" value={filtroCuenta} onChange={(e) => setFiltroCuenta(e.target.value)}>
              <option value="">Todas</option>
              {cuentas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </Campo>
            <Campo
              etiqueta="Buscar"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Integrante, cuota o referencia"
            />
          </div>

          {cargando ? (
            <p className="text-tenue">Cargando los pagos…</p>
          ) : filtrados.length === 0 ? (
            <p className="text-tenue">No hay pagos para mostrar.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead>
                  <tr className="border-b border-linea text-tenue">
                    <th className="py-2 pr-3 font-bold">Fecha</th>
                    <th className="py-2 pr-3 font-bold">Integrante</th>
                    <th className="py-2 pr-3 font-bold">Cuota</th>
                    <th className="py-2 pr-3 font-bold">Cuenta</th>
                    <th className="py-2 pr-3 font-bold">Método</th>
                    <th className="py-2 pr-3 font-bold">Referencia</th>
                    <th className="py-2 pr-3 text-right font-bold">Monto</th>
                    {escribir && <th className="py-2 font-bold">Acciones</th>}
                  </tr>
                </thead>
                <tbody>
                  {filtrados.map((p) => {
                    const c = cuotaPorId.get(p.cuota_id);
                    return (
                      <tr key={p.id} className="border-b border-linea last:border-0">
                        <td className="whitespace-nowrap py-3 pr-3 text-tinta">{fechaCorta(p.fecha)}</td>
                        <td className="py-3 pr-3 font-bold text-tinta">{nombreIntegrante(c?.integrante_id ?? null)}</td>
                        <td className="py-3 pr-3 text-tinta">{c?.nombre ?? "—"}</td>
                        <td className="py-3 pr-3 text-tinta">{nombreCuenta(p.cuenta_id)}</td>
                        <td className="py-3 pr-3 text-tinta">{p.metodo_pago || "—"}</td>
                        <td className="py-3 pr-3 text-tinta">{p.referencia || "—"}</td>
                        <td className="whitespace-nowrap py-3 pr-3 text-right font-bold text-tinta">{formatoDinero(p.monto)}</td>
                        {escribir && (
                          <td className="py-3">
                            <Boton variante="peligro" onClick={() => void borrar(p)} aria-label={`Eliminar el pago de ${formatoDinero(p.monto)}`}>
                              <Trash2 size={16} aria-hidden="true" /> Eliminar
                            </Boton>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {!cargando && (
            <p className="mt-4 text-right text-base font-black text-tinta">
              Total: {formatoDinero(total)} <span className="text-sm font-bold text-tenue">({filtrados.length} pagos)</span>
            </p>
          )}
        </Tarjeta>
      </div>
    </div>
  );
}

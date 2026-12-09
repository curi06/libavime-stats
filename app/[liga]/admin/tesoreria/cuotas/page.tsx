"use client";

import { Ban, Pencil, Trash2, X } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useLiga } from "@/app/components/LigaContext";
import { useRol } from "@/app/components/admin/RolContext";
import NavTesoreria from "@/app/components/tesoreria/NavTesoreria";
import TarjetaCifra from "@/app/components/tesoreria/TarjetaCifra";
import { Aviso, Boton, Campo, Tarjeta, TituloPagina } from "@/app/components/ui";
import { temporadaActivaDe } from "@/lib/liga";
import { traerTodo } from "@/lib/paginar";
import { traducirErrorPlan } from "@/lib/planes";
import { supabase } from "@/lib/supabase";
import { cuotaVencida, estadoCuota, fechaCorta, fechaHoyLiga, formatoDinero, puedeEscribir, puedeVer } from "@/lib/tesoreria";
import type { AdminCuotaBD, AdminIntegranteBD, AdminPagoBD } from "@/lib/tipos-db";

type Mensaje = { tipo: "exito" | "error"; texto: string } | null;
type Errores = Partial<Record<"integrante" | "nombre" | "monto" | "vencimiento", string>>;
type Integrante = Pick<AdminIntegranteBD, "id" | "nombre" | "apellido" | "estado">;
type PagoCuota = Pick<AdminPagoBD, "cuota_id" | "monto">;

const ESTADOS: AdminCuotaBD["estado"][] = ["Pendiente", "Parcial", "Pagada", "Cancelada"];
const COLOR_ESTADO: Record<AdminCuotaBD["estado"], string> = {
  Pendiente: "bg-amber-100 text-amber-900",
  Parcial: "bg-blue-100 text-blue-900",
  Pagada: "bg-green-100 text-green-900",
  Cancelada: "bg-gray-200 text-gray-700",
};

const nombreDe = (i: Integrante) => `${i.nombre} ${i.apellido || ""}`.trim();

export default function CuotasPage() {
  const { liga, temporadas } = useLiga();
  const { rolTesoreria } = useRol();
  const ver = puedeVer(rolTesoreria, "finanzas");
  const escribir = puedeEscribir(rolTesoreria, "finanzas");

  const [temporadaId, setTemporadaId] = useState<number | null>(() => temporadaActivaDe(temporadas)?.id ?? null);
  const [cuotas, setCuotas] = useState<AdminCuotaBD[]>([]);
  const [pagos, setPagos] = useState<PagoCuota[]>([]);
  const [integrantes, setIntegrantes] = useState<Integrante[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<Mensaje>(null);

  const [filtroEstado, setFiltroEstado] = useState("");
  const [busqueda, setBusqueda] = useState("");

  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [integranteId, setIntegranteId] = useState("");
  const [nombre, setNombre] = useState("");
  const [monto, setMonto] = useState("");
  const [vencimiento, setVencimiento] = useState("");
  const [observacion, setObservacion] = useState("");
  const [errores, setErrores] = useState<Errores>({});
  const [guardando, setGuardando] = useState(false);

  const hoy = fechaHoyLiga();

  const cargar = useCallback(async () => {
    const id = liga.id;
    const [c, p, n] = await Promise.all([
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
      traerTodo<PagoCuota>((d, h) =>
        supabase.from("admin_pagos").select("cuota_id, monto").eq("liga_id", id).order("id").range(d, h)
      ),
      traerTodo<Integrante>((d, h) =>
        supabase.from("admin_integrantes").select("id, nombre, apellido, estado").eq("liga_id", id).order("nombre").order("id").range(d, h)
      ),
    ]);
    const fallo = [c, p, n].find((r) => r.error)?.error;
    if (fallo) {
      console.error("Error cargando las cuotas:", fallo);
      setMensaje({ tipo: "error", texto: "No se pudieron cargar todos los datos de las cuotas." });
    }
    setCuotas(c.data ?? []);
    setPagos(p.data ?? []);
    setIntegrantes(n.data ?? []);
    setCargando(false);
  }, [liga.id, temporadaId]);

  useEffect(() => {
    if (!ver) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial desde la API
    void cargar();
  }, [ver, cargar]);

  const pagadoPorCuota = useMemo(() => {
    const m = new Map<number, number>();
    pagos.forEach((p) => m.set(p.cuota_id, (m.get(p.cuota_id) || 0) + Number(p.monto || 0)));
    return m;
  }, [pagos]);
  const pagadoDe = (c: AdminCuotaBD) => pagadoPorCuota.get(c.id) || 0;
  const saldoDe = (c: AdminCuotaBD) => Math.max(Number(c.monto || 0) - pagadoDe(c), 0);

  const nombreIntegrante = (id: number | null) => {
    const i = integrantes.find((x) => x.id === id);
    return i ? nombreDe(i) : "—";
  };

  const resumen = useMemo(() => {
    const porEstado = (e: AdminCuotaBD["estado"]) => cuotas.filter((c) => c.estado === e).length;
    const porCobrar = cuotas
      .filter((c) => c.estado === "Pendiente" || c.estado === "Parcial")
      .reduce((t, c) => t + Math.max(Number(c.monto || 0) - (pagadoPorCuota.get(c.id) || 0), 0), 0);
    return {
      pendientes: porEstado("Pendiente"),
      parciales: porEstado("Parcial"),
      pagadas: porEstado("Pagada"),
      canceladas: porEstado("Cancelada"),
      vencidas: cuotas.filter((c) => cuotaVencida(c, hoy)).length,
      porCobrar,
    };
  }, [cuotas, pagadoPorCuota, hoy]);

  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return cuotas.filter((c) => {
      if (filtroEstado && c.estado !== filtroEstado) return false;
      if (!q) return true;
      const i = integrantes.find((x) => x.id === c.integrante_id);
      return `${i ? nombreDe(i) : ""} ${c.nombre}`.toLowerCase().includes(q);
    });
  }, [cuotas, integrantes, filtroEstado, busqueda]);

  function limpiar() {
    setEditandoId(null);
    setIntegranteId("");
    setNombre("");
    setMonto("");
    setVencimiento("");
    setObservacion("");
    setErrores({});
  }

  function editar(c: AdminCuotaBD) {
    setEditandoId(c.id);
    setIntegranteId(c.integrante_id ? String(c.integrante_id) : "");
    setNombre(c.nombre);
    setMonto(String(c.monto));
    setVencimiento(c.fecha_vencimiento || "");
    setObservacion(c.observacion || "");
    setErrores({});
    setMensaje(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    setMensaje(null);
    const montoNum = Number(monto);
    const nuevos: Errores = {};
    if (!integranteId) nuevos.integrante = "Selecciona un integrante.";
    if (!nombre.trim()) nuevos.nombre = "Escribe el nombre de la cuota.";
    if (!monto || !Number.isFinite(montoNum) || montoNum <= 0) nuevos.monto = "El monto debe ser mayor que cero.";
    if (!vencimiento) nuevos.vencimiento = "Selecciona la fecha de vencimiento.";
    const actual = editandoId ? cuotas.find((c) => c.id === editandoId) : null;
    if (actual && !nuevos.monto && montoNum < pagadoDe(actual)) {
      nuevos.monto = `El monto no puede ser menor que lo ya pagado (${formatoDinero(pagadoDe(actual))}).`;
    }
    setErrores(nuevos);
    if (Object.keys(nuevos).length > 0) return;
    if (!temporadaId) {
      setMensaje({ tipo: "error", texto: "Selecciona una temporada." });
      return;
    }

    setGuardando(true);
    const datos = {
      temporada_id: temporadaId,
      integrante_id: Number(integranteId),
      nombre: nombre.trim(),
      monto: montoNum,
      fecha_vencimiento: vencimiento,
      observacion: observacion.trim() || null,
    };
    const { error } = actual
      ? await supabase
          .from("admin_cuotas")
          .update({ ...datos, estado: estadoCuota(montoNum, pagadoDe(actual), actual.estado) })
          .eq("id", actual.id)
          .eq("liga_id", liga.id)
      : await supabase.from("admin_cuotas").insert({ ...datos, estado: "Pendiente", liga_id: liga.id });
    setGuardando(false);
    if (error) {
      console.error(error);
      setMensaje({ tipo: "error", texto: traducirErrorPlan(error) });
      return;
    }
    setMensaje({ tipo: "exito", texto: actual ? "Cuota actualizada." : "Cuota creada." });
    limpiar();
    await cargar();
  }

  async function cancelar(c: AdminCuotaBD) {
    // Una cuota con pagos no se cancela: el dinero ya está en una cuenta y el resumen dejaría de cuadrar.
    if ((pagadoPorCuota.get(c.id) || 0) > 0) {
      setMensaje({
        tipo: "error",
        texto:
          "Esta cuota tiene pagos registrados y no se puede cancelar. Si no se cobrará el resto, edita la cuota y baja el monto a lo ya pagado.",
      });
      return;
    }
    if (!window.confirm(`¿Cancelar la cuota "${c.nombre}" de ${nombreIntegrante(c.integrante_id)}?`)) return;
    setMensaje(null);
    const { error } = await supabase.from("admin_cuotas").update({ estado: "Cancelada" }).eq("id", c.id).eq("liga_id", liga.id);
    if (error) {
      console.error(error);
      setMensaje({ tipo: "error", texto: traducirErrorPlan(error) });
      return;
    }
    if (editandoId === c.id) limpiar();
    setMensaje({ tipo: "exito", texto: "Cuota cancelada." });
    await cargar();
  }

  async function borrar(c: AdminCuotaBD) {
    if (pagadoPorCuota.has(c.id)) {
      setMensaje({ tipo: "error", texto: "Esta cuota tiene pagos registrados. Elimina primero los pagos desde Pagos." });
      return;
    }
    if (!window.confirm(`¿Eliminar la cuota "${c.nombre}" de ${nombreIntegrante(c.integrante_id)}? Esta acción no se puede deshacer.`)) return;
    setMensaje(null);
    const { error } = await supabase.from("admin_cuotas").delete().eq("id", c.id).eq("liga_id", liga.id);
    if (error) {
      console.error(error);
      setMensaje({ tipo: "error", texto: traducirErrorPlan(error) });
      return;
    }
    if (editandoId === c.id) limpiar();
    setMensaje({ tipo: "exito", texto: "Cuota eliminada." });
    await cargar();
  }

  if (!ver) {
    return (
      <div className="mx-auto max-w-4xl">
        <TituloPagina>Cuotas</TituloPagina>
        <NavTesoreria />
        <Aviso tipo="info">Tu rol no tiene acceso a las finanzas de la tesorería.</Aviso>
      </div>
    );
  }

  // En el formulario: integrantes activos (más el de la cuota que se edita).
  const integrantesForm = integrantes.filter((i) => i.estado === "Activo" || String(i.id) === integranteId);

  return (
    <div className="mx-auto max-w-6xl">
      <TituloPagina
        subtitulo="Cuotas que deben pagar los integrantes, por temporada"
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
        Cuotas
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
          <Aviso tipo="info">Esta liga todavía no tiene temporadas. Crea una para registrar cuotas.</Aviso>
        </div>
      )}

      <div className="space-y-6">
        {!cargando && (
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <TarjetaCifra titulo="Pendientes" valor={resumen.pendientes} />
            <TarjetaCifra titulo="Parciales" valor={resumen.parciales} />
            <TarjetaCifra titulo="Pagadas" valor={resumen.pagadas} />
            <TarjetaCifra titulo="Canceladas" valor={resumen.canceladas} />
            <TarjetaCifra titulo="Vencidas" valor={resumen.vencidas} alerta={resumen.vencidas > 0} />
            <TarjetaCifra titulo="Por cobrar" valor={formatoDinero(resumen.porCobrar)} />
          </div>
        )}

        {escribir && temporadaId && (
          <Tarjeta titulo={editandoId ? "Editar cuota" : "Nueva cuota"}>
            <form onSubmit={guardar} noValidate className="grid gap-4 md:grid-cols-3">
              <Campo
                etiqueta="Integrante"
                como="select"
                value={integranteId}
                onChange={(e) => setIntegranteId(e.target.value)}
                error={errores.integrante}
              >
                <option value="">Selecciona un integrante</option>
                {integrantesForm.map((i) => (
                  <option key={i.id} value={i.id}>
                    {nombreDe(i)}
                    {i.estado === "Activo" ? "" : ` (${i.estado.toLowerCase()})`}
                  </option>
                ))}
              </Campo>
              <Campo
                etiqueta="Nombre de la cuota"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej. Inscripción"
                error={errores.nombre}
              />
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
              />
              <Campo
                etiqueta="Fecha de vencimiento"
                type="date"
                value={vencimiento}
                onChange={(e) => setVencimiento(e.target.value)}
                error={errores.vencimiento}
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
                  {editandoId ? "Guardar cambios" : "Crear cuota"}
                </Boton>
                {editandoId && (
                  <Boton variante="secundario" onClick={limpiar}>
                    <X size={16} aria-hidden="true" /> Cancelar edición
                  </Boton>
                )}
              </div>
            </form>
          </Tarjeta>
        )}

        <Tarjeta titulo="Cuotas de la temporada">
          <div className="mb-4 grid gap-3 sm:grid-cols-2 md:max-w-xl">
            <Campo etiqueta="Filtrar por estado" como="select" value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}>
              <option value="">Todos</option>
              {ESTADOS.map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </Campo>
            <Campo
              etiqueta="Buscar"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Integrante o nombre de la cuota"
            />
          </div>

          {cargando ? (
            <p className="text-tenue">Cargando las cuotas…</p>
          ) : filtradas.length === 0 ? (
            <p className="text-tenue">No hay cuotas para mostrar.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead>
                  <tr className="border-b border-linea text-tenue">
                    <th className="py-2 pr-3 font-bold">Integrante</th>
                    <th className="py-2 pr-3 font-bold">Cuota</th>
                    <th className="py-2 pr-3 text-right font-bold">Monto</th>
                    <th className="py-2 pr-3 text-right font-bold">Pagado</th>
                    <th className="py-2 pr-3 text-right font-bold">Saldo</th>
                    <th className="py-2 pr-3 font-bold">Vence</th>
                    <th className="py-2 pr-3 font-bold">Estado</th>
                    {escribir && <th className="py-2 font-bold">Acciones</th>}
                  </tr>
                </thead>
                <tbody>
                  {filtradas.map((c) => (
                    <tr key={c.id} className="border-b border-linea last:border-0">
                      <td className="py-3 pr-3 font-bold text-tinta">{nombreIntegrante(c.integrante_id)}</td>
                      <td className="py-3 pr-3 text-tinta">{c.nombre}</td>
                      <td className="whitespace-nowrap py-3 pr-3 text-right text-tinta">{formatoDinero(c.monto)}</td>
                      <td className="whitespace-nowrap py-3 pr-3 text-right text-tinta">{formatoDinero(pagadoDe(c))}</td>
                      <td className="whitespace-nowrap py-3 pr-3 text-right font-bold text-tinta">
                        {formatoDinero(c.estado === "Cancelada" ? 0 : saldoDe(c))}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-3 text-tinta">{fechaCorta(c.fecha_vencimiento)}</td>
                      <td className="py-3 pr-3">
                        <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${COLOR_ESTADO[c.estado]}`}>
                          {c.estado}
                        </span>
                        {cuotaVencida(c, hoy) && (
                          <span className="ml-1 inline-block rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-900">
                            Vencida
                          </span>
                        )}
                      </td>
                      {escribir && (
                        <td className="py-3">
                          <div className="flex flex-wrap gap-2">
                            <Boton variante="secundario" onClick={() => editar(c)} aria-label={`Editar ${c.nombre}`}>
                              <Pencil size={16} aria-hidden="true" /> Editar
                            </Boton>
                            {c.estado !== "Cancelada" && (
                              <Boton variante="secundario" onClick={() => void cancelar(c)} aria-label={`Cancelar ${c.nombre}`}>
                                <Ban size={16} aria-hidden="true" /> Cancelar
                              </Boton>
                            )}
                            <Boton variante="peligro" onClick={() => void borrar(c)} aria-label={`Eliminar ${c.nombre}`}>
                              <Trash2 size={16} aria-hidden="true" /> Eliminar
                            </Boton>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Tarjeta>
      </div>
    </div>
  );
}

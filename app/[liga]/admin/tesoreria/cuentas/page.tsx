"use client";

import { Pencil, Power, X } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useLiga } from "@/app/components/LigaContext";
import { useRol } from "@/app/components/admin/RolContext";
import NavTesoreria from "@/app/components/tesoreria/NavTesoreria";
import { Aviso, Boton, Campo, Tarjeta, TituloPagina } from "@/app/components/ui";
import { traerTodo } from "@/lib/paginar";
import { traducirErrorPlan } from "@/lib/planes";
import { supabase } from "@/lib/supabase";
import { formatoDinero, puedeEscribir, puedeVer, saldoActualCuenta, TIPOS_CUENTA } from "@/lib/tesoreria";
import type { AdminCuentaBD, AdminEgresoBD, AdminIngresoBD, AdminPagoBD } from "@/lib/tipos-db";

type Mensaje = { tipo: "exito" | "error"; texto: string } | null;

export default function CuentasPage() {
  const { liga } = useLiga();
  const { rolTesoreria } = useRol();
  const ver = puedeVer(rolTesoreria, "finanzas");
  const escribir = puedeEscribir(rolTesoreria, "finanzas");

  const [cuentas, setCuentas] = useState<AdminCuentaBD[]>([]);
  const [ingresos, setIngresos] = useState<Pick<AdminIngresoBD, "cuenta_id" | "monto">[]>([]);
  const [pagos, setPagos] = useState<Pick<AdminPagoBD, "cuenta_id" | "monto">[]>([]);
  const [egresos, setEgresos] = useState<Pick<AdminEgresoBD, "cuenta_id" | "monto">[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<Mensaje>(null);

  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [nombre, setNombre] = useState("");
  const [tipo, setTipo] = useState<string>("Efectivo");
  const [saldoInicial, setSaldoInicial] = useState("");
  const [errores, setErrores] = useState<{ nombre?: string; saldo?: string }>({});
  const [guardando, setGuardando] = useState(false);
  const [soloActivas, setSoloActivas] = useState(true);

  const cargar = useCallback(async () => {
    const id = liga.id;
    const [c, i, p, e] = await Promise.all([
      supabase.from("admin_cuentas").select("*").eq("liga_id", id).order("nombre").order("id"),
      traerTodo<Pick<AdminIngresoBD, "cuenta_id" | "monto">>((d, h) =>
        supabase.from("admin_ingresos").select("cuenta_id, monto").eq("liga_id", id).order("id").range(d, h)
      ),
      traerTodo<Pick<AdminPagoBD, "cuenta_id" | "monto">>((d, h) =>
        supabase.from("admin_pagos").select("cuenta_id, monto").eq("liga_id", id).order("id").range(d, h)
      ),
      traerTodo<Pick<AdminEgresoBD, "cuenta_id" | "monto">>((d, h) =>
        supabase.from("admin_egresos").select("cuenta_id, monto").eq("liga_id", id).order("id").range(d, h)
      ),
    ]);
    const fallo = [c, i, p, e].find((r) => r.error)?.error;
    if (fallo) {
      console.error("Error cargando las cuentas:", fallo);
      setMensaje({ tipo: "error", texto: "No se pudieron cargar las cuentas." });
    }
    setCuentas((c.data as AdminCuentaBD[] | null) ?? []);
    setIngresos(i.data ?? []);
    setPagos(p.data ?? []);
    setEgresos(e.data ?? []);
    setCargando(false);
  }, [liga.id]);

  useEffect(() => {
    if (!ver) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void cargar();
  }, [ver, cargar]);

  function limpiar() {
    setEditandoId(null);
    setNombre("");
    setTipo("Efectivo");
    setSaldoInicial("");
    setErrores({});
  }

  function editar(c: AdminCuentaBD) {
    setEditandoId(c.id);
    setNombre(c.nombre);
    setTipo(c.tipo);
    setSaldoInicial(String(c.saldo_inicial));
    setErrores({});
    setMensaje(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    setMensaje(null);
    const nuevos: { nombre?: string; saldo?: string } = {};
    if (!nombre.trim()) nuevos.nombre = "Escribe el nombre de la cuenta.";
    const saldo = saldoInicial === "" ? 0 : Number(saldoInicial);
    if (!Number.isFinite(saldo) || saldo < 0) nuevos.saldo = "El saldo inicial no puede ser negativo.";
    setErrores(nuevos);
    if (nuevos.nombre || nuevos.saldo) return;

    setGuardando(true);
    const datos = { nombre: nombre.trim(), tipo, saldo_inicial: saldo };
    const { error } = editandoId
      ? await supabase.from("admin_cuentas").update(datos).eq("id", editandoId).eq("liga_id", liga.id)
      : await supabase.from("admin_cuentas").insert({ ...datos, activa: true, liga_id: liga.id });
    setGuardando(false);
    if (error) {
      console.error(error);
      setMensaje({ tipo: "error", texto: traducirErrorPlan(error) });
      return;
    }
    setMensaje({ tipo: "exito", texto: editandoId ? "Cuenta actualizada." : "Cuenta creada." });
    limpiar();
    await cargar();
  }

  async function cambiarEstado(c: AdminCuentaBD) {
    setMensaje(null);
    const { error } = await supabase
      .from("admin_cuentas")
      .update({ activa: !c.activa })
      .eq("id", c.id)
      .eq("liga_id", liga.id);
    if (error) {
      console.error(error);
      setMensaje({ tipo: "error", texto: traducirErrorPlan(error) });
      return;
    }
    setMensaje({ tipo: "exito", texto: c.activa ? "Cuenta desactivada. El historial se conserva." : "Cuenta activada." });
    await cargar();
  }

  if (!ver) {
    return (
      <div className="mx-auto max-w-4xl">
        <TituloPagina>Cuentas</TituloPagina>
        <NavTesoreria />
        <Aviso tipo="info">Tu rol no tiene acceso a las finanzas de la tesorería.</Aviso>
      </div>
    );
  }

  const visibles = cuentas.filter((c) => !soloActivas || c.activa);

  return (
    <div className="mx-auto max-w-5xl">
      <TituloPagina subtitulo="Dónde se guarda el dinero de la liga">Cuentas</TituloPagina>
      <NavTesoreria />

      {mensaje && (
        <div className="mb-4">
          <Aviso tipo={mensaje.tipo} onCerrar={() => setMensaje(null)}>
            {mensaje.texto}
          </Aviso>
        </div>
      )}

      <div className="space-y-6">
        {escribir && (
          <Tarjeta titulo={editandoId ? "Editar cuenta" : "Nueva cuenta"}>
            <form onSubmit={guardar} noValidate className="grid gap-4 md:grid-cols-3">
              <Campo
                etiqueta="Nombre de la cuenta"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej. Caja principal"
                error={errores.nombre}
              />
              <Campo etiqueta="Tipo" como="select" value={tipo} onChange={(e) => setTipo(e.target.value)}>
                {TIPOS_CUENTA.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Campo>
              <Campo
                etiqueta="Saldo inicial (RD$)"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={saldoInicial}
                onChange={(e) => setSaldoInicial(e.target.value)}
                placeholder="0.00"
                error={errores.saldo}
              />
              <div className="flex flex-wrap gap-2 md:col-span-3">
                <Boton type="submit" cargando={guardando}>
                  {editandoId ? "Guardar cambios" : "Crear cuenta"}
                </Boton>
                {editandoId && (
                  <Boton variante="secundario" onClick={limpiar}>
                    <X size={16} aria-hidden="true" /> Cancelar
                  </Boton>
                )}
              </div>
            </form>
          </Tarjeta>
        )}

        <Tarjeta
          titulo="Cuentas de la liga"
          acciones={
            <label className="flex items-center gap-2 text-sm font-bold text-tinta">
              <input type="checkbox" checked={soloActivas} onChange={(e) => setSoloActivas(e.target.checked)} />
              Solo activas
            </label>
          }
        >
          {cargando ? (
            <p className="text-tenue">Cargando las cuentas…</p>
          ) : visibles.length === 0 ? (
            <p className="text-tenue">Todavía no hay cuentas{soloActivas ? " activas" : ""}.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-linea text-tenue">
                    <th className="py-2 pr-3 font-bold">Cuenta</th>
                    <th className="py-2 pr-3 font-bold">Tipo</th>
                    <th className="py-2 pr-3 text-right font-bold">Saldo inicial</th>
                    <th className="py-2 pr-3 text-right font-bold">Saldo actual</th>
                    <th className="py-2 pr-3 font-bold">Estado</th>
                    {escribir && <th className="py-2 font-bold">Acciones</th>}
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((c) => {
                    const saldo = saldoActualCuenta(c, ingresos, pagos, egresos);
                    return (
                      <tr key={c.id} className="border-b border-linea last:border-0">
                        <td className="py-3 pr-3 font-bold text-tinta">{c.nombre}</td>
                        <td className="py-3 pr-3 text-tinta">{c.tipo}</td>
                        <td className="py-3 pr-3 text-right text-tinta">{formatoDinero(c.saldo_inicial)}</td>
                        <td className={`py-3 pr-3 text-right font-bold ${saldo < 0 ? "text-error" : "text-tinta"}`}>
                          {formatoDinero(saldo)}
                        </td>
                        <td className="py-3 pr-3 text-tinta">{c.activa ? "Activa" : "Inactiva"}</td>
                        {escribir && (
                          <td className="py-3">
                            <div className="flex gap-2">
                              <Boton variante="secundario" onClick={() => editar(c)} aria-label={`Editar ${c.nombre}`}>
                                <Pencil size={16} aria-hidden="true" /> Editar
                              </Boton>
                              <Boton variante="secundario" onClick={() => void cambiarEstado(c)}>
                                <Power size={16} aria-hidden="true" /> {c.activa ? "Desactivar" : "Activar"}
                              </Boton>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 text-sm text-tenue">
            Las cuentas no se borran: si ya no se usan, desactívalas y el historial se conserva.
          </p>
        </Tarjeta>
      </div>
    </div>
  );
}

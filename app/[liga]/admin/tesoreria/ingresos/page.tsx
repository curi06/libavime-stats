"use client";

import { Pencil, Trash2, X } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useLiga } from "@/app/components/LigaContext";
import { useRol } from "@/app/components/admin/RolContext";
import NavTesoreria from "@/app/components/tesoreria/NavTesoreria";
import { Aviso, Boton, Campo, Tarjeta, TituloPagina } from "@/app/components/ui";
import { temporadaActivaDe } from "@/lib/liga";
import { traerTodo } from "@/lib/paginar";
import { traducirErrorPlan } from "@/lib/planes";
import { supabase } from "@/lib/supabase";
import { fechaHoyLiga, formatoDinero, METODOS_PAGO, puedeEscribir, puedeVer, fechaCorta } from "@/lib/tesoreria";
import type { AdminCategoriaBD, AdminCuentaBD, AdminIngresoBD, AdminIntegranteBD } from "@/lib/tipos-db";

type Mensaje = { tipo: "exito" | "error"; texto: string } | null;
type Errores = Partial<Record<"categoria" | "cuenta" | "fecha" | "concepto" | "monto", string>>;
type Integrante = Pick<AdminIntegranteBD, "id" | "nombre" | "apellido">;

const nombreDe = (i: Integrante) => `${i.nombre} ${i.apellido || ""}`.trim();

export default function IngresosPage() {
  const { liga, temporadas } = useLiga();
  const { rolTesoreria } = useRol();
  const ver = puedeVer(rolTesoreria, "finanzas");
  const escribir = puedeEscribir(rolTesoreria, "finanzas");

  const [temporadaId, setTemporadaId] = useState<number | null>(() => temporadaActivaDe(temporadas)?.id ?? null);
  const [ingresos, setIngresos] = useState<AdminIngresoBD[]>([]);
  const [categorias, setCategorias] = useState<AdminCategoriaBD[]>([]);
  const [cuentas, setCuentas] = useState<AdminCuentaBD[]>([]);
  const [integrantes, setIntegrantes] = useState<Integrante[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<Mensaje>(null);

  const [filtroCategoria, setFiltroCategoria] = useState("");
  const [filtroCuenta, setFiltroCuenta] = useState("");

  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [categoriaId, setCategoriaId] = useState("");
  const [cuentaId, setCuentaId] = useState("");
  const [integranteId, setIntegranteId] = useState("");
  const [fecha, setFecha] = useState(() => fechaHoyLiga());
  const [concepto, setConcepto] = useState("");
  const [monto, setMonto] = useState("");
  const [metodoPago, setMetodoPago] = useState<string>("Efectivo");
  const [observacion, setObservacion] = useState("");
  const [errores, setErrores] = useState<Errores>({});
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    const id = liga.id;
    const [i, c, u, n] = await Promise.all([
      temporadaId
        ? traerTodo<AdminIngresoBD>((d, h) =>
            supabase
              .from("admin_ingresos")
              .select("*")
              .eq("liga_id", id)
              .eq("temporada_id", temporadaId)
              .order("fecha", { ascending: false })
              .order("id", { ascending: false })
              .range(d, h)
          )
        : Promise.resolve({ data: [] as AdminIngresoBD[], error: null }),
      supabase.from("admin_categorias").select("*").eq("liga_id", id).eq("tipo", "Ingreso").order("nombre").order("id"),
      supabase.from("admin_cuentas").select("*").eq("liga_id", id).order("nombre").order("id"),
      traerTodo<Integrante>((d, h) =>
        supabase.from("admin_integrantes").select("id, nombre, apellido").eq("liga_id", id).order("nombre").order("id").range(d, h)
      ),
    ]);
    const fallo = [i, c, u, n].find((r) => r.error)?.error;
    if (fallo) {
      console.error("Error cargando los ingresos:", fallo);
      setMensaje({ tipo: "error", texto: "No se pudieron cargar todos los datos de los ingresos." });
    }
    setIngresos(i.data ?? []);
    setCategorias((c.data as AdminCategoriaBD[] | null) ?? []);
    setCuentas((u.data as AdminCuentaBD[] | null) ?? []);
    setIntegrantes(n.data ?? []);
    setCargando(false);
  }, [liga.id, temporadaId]);

  useEffect(() => {
    if (!ver) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial desde la API
    void cargar();
  }, [ver, cargar]);

  const filtrados = useMemo(
    () =>
      ingresos.filter(
        (i) =>
          (!filtroCategoria || i.categoria_id === Number(filtroCategoria)) &&
          (!filtroCuenta || i.cuenta_id === Number(filtroCuenta))
      ),
    [ingresos, filtroCategoria, filtroCuenta]
  );
  const total = filtrados.reduce((t, i) => t + Number(i.monto || 0), 0);

  const nombreCategoria = (id: number | null) => categorias.find((c) => c.id === id)?.nombre ?? "—";
  const nombreCuenta = (id: number | null) => cuentas.find((c) => c.id === id)?.nombre ?? "—";
  const nombreIntegrante = (id: number | null) => {
    const i = integrantes.find((x) => x.id === id);
    return i ? nombreDe(i) : "—";
  };

  function limpiar() {
    setEditandoId(null);
    setCategoriaId("");
    setCuentaId("");
    setIntegranteId("");
    setFecha(fechaHoyLiga());
    setConcepto("");
    setMonto("");
    setMetodoPago("Efectivo");
    setObservacion("");
    setErrores({});
  }

  function editar(i: AdminIngresoBD) {
    setEditandoId(i.id);
    setCategoriaId(i.categoria_id ? String(i.categoria_id) : "");
    setCuentaId(i.cuenta_id ? String(i.cuenta_id) : "");
    setIntegranteId(i.integrante_id ? String(i.integrante_id) : "");
    setFecha(i.fecha);
    setConcepto(i.concepto);
    setMonto(String(i.monto));
    setMetodoPago(i.metodo_pago || "Efectivo");
    setObservacion(i.observacion || "");
    setErrores({});
    setMensaje(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    setMensaje(null);
    const montoNum = Number(monto);
    const nuevos: Errores = {};
    if (!categoriaId) nuevos.categoria = "Selecciona una categoría.";
    if (!cuentaId) nuevos.cuenta = "Selecciona la cuenta donde entró el dinero.";
    if (!fecha) nuevos.fecha = "Selecciona la fecha del ingreso.";
    if (!concepto.trim()) nuevos.concepto = "Escribe el concepto del ingreso.";
    if (!monto || !Number.isFinite(montoNum) || montoNum <= 0) nuevos.monto = "El monto debe ser mayor que cero.";
    setErrores(nuevos);
    if (Object.keys(nuevos).length > 0) return;
    if (!temporadaId) {
      setMensaje({ tipo: "error", texto: "Selecciona una temporada." });
      return;
    }

    setGuardando(true);
    const datos = {
      temporada_id: temporadaId,
      categoria_id: Number(categoriaId),
      integrante_id: integranteId ? Number(integranteId) : null,
      cuenta_id: Number(cuentaId),
      fecha,
      concepto: concepto.trim(),
      monto: montoNum,
      metodo_pago: metodoPago,
      observacion: observacion.trim() || null,
    };
    const { error } = editandoId
      ? await supabase.from("admin_ingresos").update(datos).eq("id", editandoId).eq("liga_id", liga.id)
      : await supabase.from("admin_ingresos").insert({ ...datos, liga_id: liga.id });
    setGuardando(false);
    if (error) {
      console.error(error);
      setMensaje({ tipo: "error", texto: traducirErrorPlan(error) });
      return;
    }
    setMensaje({ tipo: "exito", texto: editandoId ? "Ingreso actualizado." : "Ingreso registrado." });
    limpiar();
    await cargar();
  }

  async function borrar(i: AdminIngresoBD) {
    if (!window.confirm(`¿Eliminar el ingreso "${i.concepto}" por ${formatoDinero(i.monto)}? Esta acción no se puede deshacer.`)) return;
    setMensaje(null);
    const { error } = await supabase.from("admin_ingresos").delete().eq("id", i.id).eq("liga_id", liga.id);
    if (error) {
      console.error(error);
      setMensaje({ tipo: "error", texto: traducirErrorPlan(error) });
      return;
    }
    if (editandoId === i.id) limpiar();
    setMensaje({ tipo: "exito", texto: "Ingreso eliminado." });
    await cargar();
  }

  if (!ver) {
    return (
      <div className="mx-auto max-w-4xl">
        <TituloPagina>Ingresos</TituloPagina>
        <NavTesoreria />
        <Aviso tipo="info">Tu rol no tiene acceso a las finanzas de la tesorería.</Aviso>
      </div>
    );
  }

  // En el formulario: categorías y cuentas activas (más la que ya tenga el ingreso que se edita).
  const categoriasForm = categorias.filter((c) => c.activa || String(c.id) === categoriaId);
  const cuentasForm = cuentas.filter((c) => c.activa || String(c.id) === cuentaId);

  return (
    <div className="mx-auto max-w-6xl">
      <TituloPagina
        subtitulo="Dinero que entra a la liga, por temporada"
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
        Ingresos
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
          <Aviso tipo="info">Esta liga todavía no tiene temporadas. Crea una para registrar ingresos.</Aviso>
        </div>
      )}

      <div className="space-y-6">
        {escribir && temporadaId && (
          <Tarjeta titulo={editandoId ? "Editar ingreso" : "Nuevo ingreso"}>
            <form onSubmit={guardar} noValidate className="grid gap-4 md:grid-cols-3">
              <Campo
                etiqueta="Categoría"
                como="select"
                value={categoriaId}
                onChange={(e) => setCategoriaId(e.target.value)}
                error={errores.categoria}
              >
                <option value="">Selecciona una categoría</option>
                {categoriasForm.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                    {c.activa ? "" : " (inactiva)"}
                  </option>
                ))}
              </Campo>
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
                    {c.activa ? "" : " (inactiva)"}
                  </option>
                ))}
              </Campo>
              <Campo
                etiqueta="Integrante (opcional)"
                como="select"
                value={integranteId}
                onChange={(e) => setIntegranteId(e.target.value)}
              >
                <option value="">Sin integrante específico</option>
                {integrantes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {nombreDe(n)}
                  </option>
                ))}
              </Campo>
              <Campo etiqueta="Fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} error={errores.fecha} />
              <Campo
                etiqueta="Concepto"
                value={concepto}
                onChange={(e) => setConcepto(e.target.value)}
                placeholder="Ej. Patrocinio de uniformes"
                error={errores.concepto}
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
              <Campo etiqueta="Método de pago" como="select" value={metodoPago} onChange={(e) => setMetodoPago(e.target.value)}>
                {METODOS_PAGO.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Campo>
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
                  {editandoId ? "Guardar cambios" : "Registrar ingreso"}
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

        <Tarjeta titulo="Ingresos de la temporada">
          <div className="mb-4 grid gap-3 sm:grid-cols-2 md:max-w-xl">
            <Campo etiqueta="Filtrar por categoría" como="select" value={filtroCategoria} onChange={(e) => setFiltroCategoria(e.target.value)}>
              <option value="">Todas</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </Campo>
            <Campo etiqueta="Filtrar por cuenta" como="select" value={filtroCuenta} onChange={(e) => setFiltroCuenta(e.target.value)}>
              <option value="">Todas</option>
              {cuentas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </Campo>
          </div>

          {cargando ? (
            <p className="text-tenue">Cargando los ingresos…</p>
          ) : filtrados.length === 0 ? (
            <p className="text-tenue">No hay ingresos para mostrar.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead>
                  <tr className="border-b border-linea text-tenue">
                    <th className="py-2 pr-3 font-bold">Fecha</th>
                    <th className="py-2 pr-3 font-bold">Concepto</th>
                    <th className="py-2 pr-3 font-bold">Categoría</th>
                    <th className="py-2 pr-3 font-bold">Cuenta</th>
                    <th className="py-2 pr-3 font-bold">Integrante</th>
                    <th className="py-2 pr-3 font-bold">Método</th>
                    <th className="py-2 pr-3 text-right font-bold">Monto</th>
                    {escribir && <th className="py-2 font-bold">Acciones</th>}
                  </tr>
                </thead>
                <tbody>
                  {filtrados.map((i) => (
                    <tr key={i.id} className="border-b border-linea last:border-0">
                      <td className="whitespace-nowrap py-3 pr-3 text-tinta">{fechaCorta(i.fecha)}</td>
                      <td className="py-3 pr-3 font-bold text-tinta">{i.concepto}</td>
                      <td className="py-3 pr-3 text-tinta">{nombreCategoria(i.categoria_id)}</td>
                      <td className="py-3 pr-3 text-tinta">{nombreCuenta(i.cuenta_id)}</td>
                      <td className="py-3 pr-3 text-tinta">{nombreIntegrante(i.integrante_id)}</td>
                      <td className="py-3 pr-3 text-tinta">{i.metodo_pago || "—"}</td>
                      <td className="whitespace-nowrap py-3 pr-3 text-right font-bold text-tinta">{formatoDinero(i.monto)}</td>
                      {escribir && (
                        <td className="py-3">
                          <div className="flex gap-2">
                            <Boton variante="secundario" onClick={() => editar(i)} aria-label={`Editar ${i.concepto}`}>
                              <Pencil size={16} aria-hidden="true" /> Editar
                            </Boton>
                            <Boton variante="peligro" onClick={() => void borrar(i)} aria-label={`Eliminar ${i.concepto}`}>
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

          {!cargando && (
            <p className="mt-4 text-right text-base font-black text-tinta">
              Total: {formatoDinero(total)} <span className="text-sm font-bold text-tenue">({filtrados.length} ingresos)</span>
            </p>
          )}
        </Tarjeta>
      </div>
    </div>
  );
}

"use client";

import { Printer } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useLiga } from "@/app/components/LigaContext";
import { useRol } from "@/app/components/admin/RolContext";
import NavTesoreria from "@/app/components/tesoreria/NavTesoreria";
import TarjetaCifra from "@/app/components/tesoreria/TarjetaCifra";
import { Aviso, Boton, Campo, Tarjeta, TituloPagina } from "@/app/components/ui";
import { temporadaActivaDe } from "@/lib/liga";
import { traerTodo } from "@/lib/paginar";
import { supabase } from "@/lib/supabase";
import { useModoApp } from "@/lib/modo-app";
import { esNativo } from "@/lib/guardar-archivo";
import {
  calcularResumen,
  ESTADOS_ASISTENCIA,
  estadoCuota,
  fechaCorta,
  fechaHoyLiga,
  formatoDinero,
  porcentajeDe,
  puedeVer,
  saldoActualCuenta,
} from "@/lib/tesoreria";
import type {
  AdminCuentaBD,
  AdminActividadBD,
  AdminAsistenciaBD,
  AdminCuotaBD,
  AdminEgresoBD,
  AdminIngresoBD,
  AdminIntegranteBD,
  AdminPagoBD,
} from "@/lib/tipos-db";

type Integrante = AdminIntegranteBD;
type Datos = {
  cuentas: AdminCuentaBD[];
  ingresos: AdminIngresoBD[];
  egresos: AdminEgresoBD[];
  cuotas: AdminCuotaBD[];
  pagos: AdminPagoBD[];
  integrantes: Integrante[];
  actividades: AdminActividadBD[];
  asistencias: AdminAsistenciaBD[];
};
const VACIO: Datos = { cuentas: [], ingresos: [], egresos: [], cuotas: [], pagos: [], integrantes: [], actividades: [], asistencias: [] };

type Seccion = "resumen" | "cuentas" | "cuotas" | "movimientos" | "integrantes" | "asistencias";
const SECCIONES: { id: Seccion; etiqueta: string }[] = [
  { id: "resumen", etiqueta: "Resumen financiero" },
  { id: "cuentas", etiqueta: "Saldo por cuenta" },
  { id: "cuotas", etiqueta: "Cuotas y pagos" },
  { id: "movimientos", etiqueta: "Movimientos financieros" },
  { id: "integrantes", etiqueta: "Integrantes" },
  { id: "asistencias", etiqueta: "Actividades y asistencia" },
];
const SECCIONES_OPERACION: Seccion[] = ["integrantes", "asistencias"];

const ESTADOS_FILTRO = ["Pendiente", "Parcial", "Pagada", "Vencida"] as const;

const nombreDe = (i: Integrante) => `${i.nombre} ${i.apellido || ""}`.trim();
const suma = (filas: { monto: number | null }[]) => filas.reduce((t, f) => t + Number(f.monto || 0), 0);

// Al imprimir solo sale el reporte: se oculta lo demás del panel (barra lateral, avisos, etc.).
const ESTILO_IMPRESION = `
@media print {
  @page { margin: 12mm; }
  body :is(aside, header.fixed) { display: none !important; }
  main > :not(#reporte-tesoreria):not(:has(#reporte-tesoreria)) { display: none !important; }
  main { padding: 0 !important; }
  body { background: #fff !important; }
  #reporte-tesoreria table { min-width: 0 !important; }
  #reporte-tesoreria thead { display: table-header-group; }
  #reporte-tesoreria tr { break-inside: avoid; }
}
`;

const TH = "py-2 pr-3 font-bold";
const TD = "py-2 pr-3 text-tinta";

export default function ReportesPage() {
  const { liga, nombre: nombreLiga, temporadas } = useLiga();
  const { rolTesoreria } = useRol();
  const modoApp = useModoApp();
  const [avisoImprimir, setAvisoImprimir] = useState(false);
  const ver = puedeVer(rolTesoreria, "finanzas");
  const verOperacion = puedeVer(rolTesoreria, "operacion");

  const [temporadaId, setTemporadaId] = useState<number | null>(() => temporadaActivaDe(temporadas)?.id ?? null);
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [cuentaId, setCuentaId] = useState("");
  const [estadoFiltro, setEstadoFiltro] = useState("");
  const [secciones, setSecciones] = useState<Record<Seccion, boolean>>({
    resumen: true,
    cuentas: true,
    cuotas: true,
    movimientos: true,
    integrantes: true,
    asistencias: true,
  });

  const [datos, setDatos] = useState<Datos>(VACIO);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!ver) return;
    let vigente = true;
    async function cargar() {
      const id = liga.id;
      const [cuentas, ingresos, egresos, cuotas, pagos, integrantes, actividades, asistencias] = await Promise.all([
        traerTodo<AdminCuentaBD>((d, h) => supabase.from("admin_cuentas").select("*").eq("liga_id", id).order("nombre").order("id").range(d, h)),
        traerTodo<AdminIngresoBD>((d, h) => supabase.from("admin_ingresos").select("*").eq("liga_id", id).order("id").range(d, h)),
        traerTodo<AdminEgresoBD>((d, h) => supabase.from("admin_egresos").select("*").eq("liga_id", id).order("id").range(d, h)),
        traerTodo<AdminCuotaBD>((d, h) =>
          supabase.from("admin_cuotas").select("*").eq("liga_id", id).order("fecha_vencimiento", { ascending: true }).order("id").range(d, h)
        ),
        traerTodo<AdminPagoBD>((d, h) => supabase.from("admin_pagos").select("*").eq("liga_id", id).order("id").range(d, h)),
        traerTodo<Integrante>((d, h) =>
          supabase.from("admin_integrantes").select("*").eq("liga_id", id).order("nombre").order("id").range(d, h)
        ),
        traerTodo<AdminActividadBD>((d, h) =>
          supabase.from("admin_actividades").select("*").eq("liga_id", id).order("fecha", { ascending: true }).order("id").range(d, h)
        ),
        traerTodo<AdminAsistenciaBD>((d, h) => supabase.from("admin_asistencias").select("*").eq("liga_id", id).order("id").range(d, h)),
      ]);
      if (!vigente) return;
      const fallo = [cuentas, ingresos, egresos, cuotas, pagos, integrantes, actividades, asistencias].find((r) => r.error)?.error;
      if (fallo) console.error("Error cargando los reportes:", fallo);
      setError(fallo ? "No se pudieron cargar todos los datos del reporte." : "");
      setDatos({
        cuentas: cuentas.data ?? [],
        ingresos: ingresos.data ?? [],
        egresos: egresos.data ?? [],
        cuotas: cuotas.data ?? [],
        pagos: pagos.data ?? [],
        integrantes: integrantes.data ?? [],
        actividades: actividades.data ?? [],
        asistencias: asistencias.data ?? [],
      });
      setCargando(false);
    }
    void cargar();
    return () => {
      vigente = false;
    };
  }, [liga.id, ver]);

  const hoy = fechaHoyLiga();
  const cuentaNum = cuentaId ? Number(cuentaId) : null;

  const resumen = useMemo(
    () => calcularResumen({ ...datos, temporadaId, hoy }),
    [datos, temporadaId, hoy]
  );

  const nombreCuenta = (id: number | null) => datos.cuentas.find((c) => c.id === id)?.nombre ?? "—";
  const nombreIntegrante = (id: number | null) => {
    const i = datos.integrantes.find((x) => x.id === id);
    return i ? nombreDe(i) : "—";
  };

  // Cuotas de la temporada sin las canceladas (igual que el resumen) y lo pagado de cada una.
  const filasCuotas = useMemo(() => {
    const cuotasT = datos.cuotas.filter((c) => (!temporadaId || c.temporada_id === temporadaId) && c.estado !== "Cancelada");
    const pagado = new Map<number, number>();
    datos.pagos.forEach((p) => pagado.set(p.cuota_id, (pagado.get(p.cuota_id) || 0) + Number(p.monto || 0)));
    return cuotasT.map((c) => {
      const monto = Number(c.monto || 0);
      const pag = pagado.get(c.id) || 0;
      const vencida = pag < monto && !!c.fecha_vencimiento && c.fecha_vencimiento < hoy;
      const estado = vencida ? "Vencida" : estadoCuota(monto, pag, c.estado);
      return { cuota: c, monto, pagado: pag, saldo: Math.max(monto - Math.min(monto, pag), 0), vencida, estado };
    });
  }, [datos.cuotas, datos.pagos, temporadaId, hoy]);

  const filasCuotasVisibles = useMemo(
    () => (estadoFiltro ? filasCuotas.filter((f) => f.estado === estadoFiltro) : filasCuotas),
    [filasCuotas, estadoFiltro]
  );

  // Saldo por cuenta con todos los movimientos (igual que "Dinero disponible").
  const filasCuentas = useMemo(() => {
    const de = (filas: { cuenta_id: number | null; monto: number | null }[], id: number) =>
      suma(filas.filter((f) => f.cuenta_id === id));
    return datos.cuentas
      .filter((c) => cuentaNum == null || c.id === cuentaNum)
      .map((c) => ({
        cuenta: c,
        ingresos: de(datos.ingresos, c.id),
        pagos: de(datos.pagos, c.id),
        egresos: de(datos.egresos, c.id),
        saldo: saldoActualCuenta(c, datos.ingresos, datos.pagos, datos.egresos),
      }));
  }, [datos, cuentaNum]);

  const movimientos = useMemo(() => {
    const idsCuotas = new Set(filasCuotas.map((f) => f.cuota.id));
    const cuotaPorId = new Map(filasCuotas.map((f) => [f.cuota.id, f.cuota]));
    type Mov = { clave: string; fecha: string; tipo: "Ingreso" | "Pago de cuota" | "Egreso"; concepto: string; cuenta: number | null; metodo: string | null; monto: number };
    const lista: Mov[] = [
      ...datos.ingresos
        .filter((i) => !temporadaId || i.temporada_id === temporadaId)
        .map((i): Mov => ({ clave: `i${i.id}`, fecha: i.fecha, tipo: "Ingreso", concepto: i.concepto, cuenta: i.cuenta_id, metodo: i.metodo_pago, monto: Number(i.monto || 0) })),
      ...datos.pagos
        .filter((p) => idsCuotas.has(p.cuota_id))
        .map((p): Mov => {
          const c = cuotaPorId.get(p.cuota_id);
          return {
            clave: `p${p.id}`,
            fecha: p.fecha,
            tipo: "Pago de cuota",
            concepto: c ? `${c.nombre} · ${nombreIntegrante(c.integrante_id)}` : "Pago de cuota",
            cuenta: p.cuenta_id,
            metodo: p.metodo_pago,
            monto: Number(p.monto || 0),
          };
        }),
      ...datos.egresos
        .filter((e) => !temporadaId || e.temporada_id === temporadaId)
        .map((e): Mov => ({
          clave: `e${e.id}`,
          fecha: e.fecha,
          tipo: "Egreso",
          concepto: e.beneficiario ? `${e.concepto} · ${e.beneficiario}` : e.concepto,
          cuenta: e.cuenta_id,
          metodo: e.metodo_pago,
          monto: Number(e.monto || 0),
        })),
    ];
    return lista
      .filter((m) => {
        const f = m.fecha.slice(0, 10);
        if (desde && f < desde) return false;
        if (hasta && f > hasta) return false;
        if (cuentaNum != null && m.cuenta !== cuentaNum) return false;
        return true;
      })
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.clave.localeCompare(b.clave));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nombreIntegrante depende solo de datos.integrantes
  }, [datos, temporadaId, filasCuotas, desde, hasta, cuentaNum]);

  // Actividades de la temporada (y del rango de fechas) y su asistencia.
  const actividadesT = useMemo(
    () =>
      datos.actividades.filter((a) => {
        if (temporadaId && a.temporada_id !== temporadaId) return false;
        const f = (a.fecha ?? "").slice(0, 10);
        if (desde && (!f || f < desde)) return false;
        if (hasta && (!f || f > hasta)) return false;
        return true;
      }),
    [datos.actividades, temporadaId, desde, hasta]
  );
  const asistenciasT = useMemo(() => {
    const ids = new Set(actividadesT.map((a) => a.id));
    return datos.asistencias.filter((a) => ids.has(a.actividad_id));
  }, [datos.asistencias, actividadesT]);
  const filasAsistencia = useMemo(() => {
    const por = new Map<number, Record<(typeof ESTADOS_ASISTENCIA)[number], number>>();
    asistenciasT.forEach((a) => {
      const f = por.get(a.integrante_id) ?? { Presente: 0, Ausente: 0, Excusado: 0, Tarde: 0 };
      f[a.estado] = (f[a.estado] ?? 0) + 1;
      por.set(a.integrante_id, f);
    });
    return datos.integrantes
      .filter((i) => por.has(i.id))
      .map((i) => {
        const f = por.get(i.id)!;
        const total = f.Presente + f.Ausente + f.Excusado + f.Tarde;
        return { integrante: i, ...f, total, asistio: f.Presente + f.Tarde };
      })
      .sort((a, b) => b.asistio / b.total - a.asistio / a.total || b.total - a.total);
  }, [datos.integrantes, asistenciasT]);
  const asistenciasPorActividad = useMemo(() => {
    const m = new Map<number, number>();
    asistenciasT.forEach((a) => m.set(a.actividad_id, (m.get(a.actividad_id) || 0) + 1));
    return m;
  }, [asistenciasT]);

  if (!ver) {
    return (
      <div className="mx-auto max-w-4xl">
        <TituloPagina>Reportes</TituloPagina>
        <NavTesoreria />
        <Aviso tipo="info">Tu rol no tiene acceso a las finanzas de la tesorería.</Aviso>
      </div>
    );
  }

  const temporada = temporadas.find((t) => t.id === temporadaId) ?? null;
  const nombreTemporada = temporada ? (/^temporada\b/i.test(temporada.nombre) ? temporada.nombre : `Temporada ${temporada.nombre}`) : "Sin temporada";

  const filtros: string[] = [];
  if (desde || hasta) filtros.push(`Fechas: ${desde ? fechaCorta(desde) : "inicio"} al ${hasta ? fechaCorta(hasta) : "hoy"}`);
  if (cuentaNum != null) filtros.push(`Cuenta: ${nombreCuenta(cuentaNum)}`);
  if (estadoFiltro) filtros.push(`Estado de cuotas: ${estadoFiltro}`);

  const totIngresos = suma(movimientos.filter((m) => m.tipo === "Ingreso"));
  const totPagos = suma(movimientos.filter((m) => m.tipo === "Pago de cuota"));
  const totEgresos = suma(movimientos.filter((m) => m.tipo === "Egreso"));
  const totalCuentasActivas = filasCuentas.filter((f) => f.cuenta.activa).reduce((t, f) => t + f.saldo, 0);
  const seccionesVisibles = SECCIONES.filter((s) => verOperacion || !SECCIONES_OPERACION.includes(s.id));
  const activa = (id: Seccion) => secciones[id] && seccionesVisibles.some((s) => s.id === id);
  const algunaSeccion = seccionesVisibles.some((s) => secciones[s.id]);
  const integrantesActivos = datos.integrantes.filter((i) => i.estado === "Activo").length;

  return (
    <div id="reporte-tesoreria" className="mx-auto max-w-6xl">
      <style>{ESTILO_IMPRESION}</style>

      <div className="print:hidden">
        <TituloPagina
          subtitulo="Reportes imprimibles de la tesorería"
          acciones={
            <>
              {temporadas.length > 0 && (
                <Campo etiqueta="Temporada" como="select" value={temporadaId ?? ""} onChange={(e) => setTemporadaId(Number(e.target.value))}>
                  {temporadas.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nombre}
                      {t.activa ? " (activa)" : ""}
                    </option>
                  ))}
                </Campo>
              )}
              <Boton type="button" onClick={() => {
                  // La impresión no existe en la app: se avisa en lugar de fallar en silencio.
                  if (modoApp && (esNativo() || typeof window.print !== "function")) setAvisoImprimir(true);
                  else window.print();
                }} disabled={cargando || !algunaSeccion}>
                <Printer size={16} aria-hidden="true" /> Imprimir
              </Boton>
            </>
          }
        >
          Reportes
        </TituloPagina>
        <NavTesoreria />
        {avisoImprimir && (
          <Aviso tipo="info">Para imprimir, abre el reporte en la computadora.</Aviso>
        )}

        {error && (
          <div className="mb-4">
            <Aviso tipo="error">{error}</Aviso>
          </div>
        )}
        {temporadas.length === 0 && (
          <div className="mb-4">
            <Aviso tipo="info">Esta liga todavía no tiene temporadas.</Aviso>
          </div>
        )}

        <div className="mb-6">
          <Tarjeta titulo="Filtros del reporte">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Campo etiqueta="Desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
              <Campo etiqueta="Hasta" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
              <Campo etiqueta="Cuenta" como="select" value={cuentaId} onChange={(e) => setCuentaId(e.target.value)}>
                <option value="">Todas</option>
                {datos.cuentas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </Campo>
              <Campo etiqueta="Estado de las cuotas" como="select" value={estadoFiltro} onChange={(e) => setEstadoFiltro(e.target.value)}>
                <option value="">Todos</option>
                {ESTADOS_FILTRO.map((e) => (
                  <option key={e} value={e}>
                    {e}
                  </option>
                ))}
              </Campo>
            </div>
            <p className="mt-2 text-sm text-tenue">
              Las fechas y la cuenta se aplican a los movimientos (y la cuenta también al saldo por cuenta); las fechas también a las
              actividades. El resumen, las cuotas y los integrantes siempre son de la temporada completa.
            </p>
            <fieldset className="mt-4">
              <legend className="mb-2 text-sm font-bold text-tenue">Secciones a imprimir</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {seccionesVisibles.map((s) => (
                  <label key={s.id} className="flex min-h-11 items-center gap-2 text-tinta">
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      checked={secciones[s.id]}
                      onChange={(e) => setSecciones((x) => ({ ...x, [s.id]: e.target.checked }))}
                    />
                    {s.etiqueta}
                  </label>
                ))}
              </div>
            </fieldset>
            {(desde || hasta || cuentaId || estadoFiltro) && (
              <div className="mt-2">
                <Boton
                  type="button"
                  variante="secundario"
                  onClick={() => {
                    setDesde("");
                    setHasta("");
                    setCuentaId("");
                    setEstadoFiltro("");
                  }}
                >
                  Limpiar filtros
                </Boton>
              </div>
            )}
          </Tarjeta>
        </div>
      </div>

      {/* Encabezado que solo sale al imprimir */}
      <div className="mb-4 hidden border-b border-linea pb-3 print:block">
        <p className="text-sm font-bold text-tenue">{nombreLiga}</p>
        <h1 className="text-2xl font-extrabold text-tinta">Reporte de tesorería</h1>
        <p className="text-sm text-tinta">
          {nombreTemporada} · Emitido el {fechaCorta(hoy)}
        </p>
        {filtros.length > 0 && <p className="text-sm text-tinta">Filtros: {filtros.join(" · ")}</p>}
      </div>

      {cargando ? (
        <p className="text-tenue">Cargando el reporte…</p>
      ) : !algunaSeccion ? (
        <Aviso tipo="info">Selecciona al menos una sección para el reporte.</Aviso>
      ) : (
        <div className="space-y-6">
          {activa("resumen") && (
            <Tarjeta titulo="Resumen financiero" className="break-inside-avoid">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <TarjetaCifra titulo="Dinero disponible" valor={formatoDinero(resumen.dineroDisponible)} detalle="En las cuentas activas" />
                <TarjetaCifra titulo="Ingresos" valor={formatoDinero(resumen.ingresos)} />
                <TarjetaCifra titulo="Pagos de cuotas" valor={formatoDinero(resumen.pagosCuotas)} />
                <TarjetaCifra titulo="Egresos" valor={formatoDinero(resumen.egresos)} />
                <TarjetaCifra titulo="Balance de la temporada" valor={formatoDinero(resumen.balance)} alerta={resumen.balance < 0} />
                <TarjetaCifra titulo="Cuotas pendientes" valor={resumen.cuotasPendientes} detalle={`${formatoDinero(resumen.montoPendiente)} por cobrar`} />
                <TarjetaCifra titulo="Cuotas vencidas" valor={resumen.cuotasVencidas} alerta={resumen.cuotasVencidas > 0} />
                <TarjetaCifra titulo="Cobranza" valor={`${resumen.cobranza}%`} />
              </div>
            </Tarjeta>
          )}

          {activa("cuentas") && (
            <Tarjeta titulo="Saldo por cuenta" className="break-inside-avoid">
              {filasCuentas.length === 0 ? (
                <p className="text-tenue">No hay cuentas para mostrar.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-linea text-tenue">
                        <th className={TH}>Cuenta</th>
                        <th className={TH}>Tipo</th>
                        <th className={`${TH} text-right`}>Saldo inicial</th>
                        <th className={`${TH} text-right`}>Ingresos</th>
                        <th className={`${TH} text-right`}>Pagos</th>
                        <th className={`${TH} text-right`}>Egresos</th>
                        <th className="py-2 text-right font-bold">Saldo actual</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filasCuentas.map((f) => (
                        <tr key={f.cuenta.id} className="break-inside-avoid border-b border-linea last:border-0">
                          <td className={`${TD} font-bold`}>
                            {f.cuenta.nombre}
                            {!f.cuenta.activa && <span className="font-normal text-tenue"> (inactiva)</span>}
                          </td>
                          <td className={TD}>{f.cuenta.tipo}</td>
                          <td className={`${TD} whitespace-nowrap text-right`}>{formatoDinero(f.cuenta.saldo_inicial)}</td>
                          <td className={`${TD} whitespace-nowrap text-right`}>{formatoDinero(f.ingresos)}</td>
                          <td className={`${TD} whitespace-nowrap text-right`}>{formatoDinero(f.pagos)}</td>
                          <td className={`${TD} whitespace-nowrap text-right`}>{formatoDinero(f.egresos)}</td>
                          <td className={`py-2 whitespace-nowrap text-right font-bold ${f.saldo < 0 ? "text-error" : "text-tinta"}`}>
                            {formatoDinero(f.saldo)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-3 text-right text-base font-black text-tinta">
                Total de cuentas activas: {formatoDinero(totalCuentasActivas)}
              </p>
              <p className="text-right text-xs text-tenue">Incluye todos los movimientos, sin filtro de fechas.</p>
            </Tarjeta>
          )}

          {activa("cuotas") && (
            <Tarjeta titulo="Cuotas y pagos por integrante">
              {filasCuotasVisibles.length === 0 ? (
                <p className="text-tenue">No hay cuotas para mostrar.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[800px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-linea text-tenue">
                        <th className={TH}>Integrante</th>
                        <th className={TH}>Cuota</th>
                        <th className={TH}>Vencimiento</th>
                        <th className={`${TH} text-right`}>Monto</th>
                        <th className={`${TH} text-right`}>Pagado</th>
                        <th className={`${TH} text-right`}>Saldo</th>
                        <th className="py-2 font-bold">Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filasCuotasVisibles.map((f) => (
                        <tr key={f.cuota.id} className="break-inside-avoid border-b border-linea last:border-0">
                          <td className={`${TD} font-bold`}>{nombreIntegrante(f.cuota.integrante_id)}</td>
                          <td className={TD}>{f.cuota.nombre}</td>
                          <td className={`${TD} whitespace-nowrap`}>{fechaCorta(f.cuota.fecha_vencimiento)}</td>
                          <td className={`${TD} whitespace-nowrap text-right`}>{formatoDinero(f.monto)}</td>
                          <td className={`${TD} whitespace-nowrap text-right`}>{formatoDinero(f.pagado)}</td>
                          <td className={`${TD} whitespace-nowrap text-right`}>{formatoDinero(f.saldo)}</td>
                          <td className={`py-2 font-bold ${f.vencida ? "text-error" : "text-tinta"}`}>{f.estado}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-4 text-right text-base font-black text-tinta">
                Monto: {formatoDinero(suma(filasCuotasVisibles.map((f) => ({ monto: f.monto }))))} · Pagado:{" "}
                {formatoDinero(suma(filasCuotasVisibles.map((f) => ({ monto: f.pagado }))))} · Saldo:{" "}
                {formatoDinero(suma(filasCuotasVisibles.map((f) => ({ monto: f.saldo }))))}{" "}
                <span className="text-sm font-bold text-tenue">({filasCuotasVisibles.length} cuotas)</span>
              </p>
              <p className="text-right text-xs text-tenue">No incluye las cuotas canceladas.</p>
            </Tarjeta>
          )}

          {activa("movimientos") && (
            <Tarjeta titulo="Movimientos financieros">
              {movimientos.length === 0 ? (
                <p className="text-tenue">No hay movimientos para los filtros seleccionados.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[800px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-linea text-tenue">
                        <th className={TH}>Fecha</th>
                        <th className={TH}>Tipo</th>
                        <th className={TH}>Concepto</th>
                        <th className={TH}>Cuenta</th>
                        <th className={TH}>Método</th>
                        <th className="py-2 text-right font-bold">Monto</th>
                      </tr>
                    </thead>
                    <tbody>
                      {movimientos.map((m) => (
                        <tr key={m.clave} className="break-inside-avoid border-b border-linea last:border-0">
                          <td className={`${TD} whitespace-nowrap`}>{fechaCorta(m.fecha)}</td>
                          <td className={TD}>{m.tipo}</td>
                          <td className={TD}>{m.concepto}</td>
                          <td className={TD}>{nombreCuenta(m.cuenta)}</td>
                          <td className={TD}>{m.metodo || "—"}</td>
                          <td className={`py-2 whitespace-nowrap text-right font-bold ${m.tipo === "Egreso" ? "text-error" : "text-tinta"}`}>
                            {m.tipo === "Egreso" ? "−" : ""}
                            {formatoDinero(m.monto)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="mt-4 break-inside-avoid text-right text-base font-black text-tinta">
                <p>
                  Ingresos: {formatoDinero(totIngresos)} · Pagos de cuotas: {formatoDinero(totPagos)} · Egresos: {formatoDinero(totEgresos)}
                </p>
                <p>Balance del período: {formatoDinero(totIngresos + totPagos - totEgresos)}</p>
                <p className="text-sm font-bold text-tenue">({movimientos.length} movimientos)</p>
              </div>
            </Tarjeta>
          )}

          {activa("integrantes") && (
            <Tarjeta titulo="Integrantes">
              {datos.integrantes.length === 0 ? (
                <p className="text-tenue">No hay integrantes registrados.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-linea text-tenue">
                        <th className={TH}>Nombre</th>
                        <th className={TH}>Tipo</th>
                        <th className={TH}>Estado</th>
                        <th className={TH}>Teléfono</th>
                        <th className="py-2 font-bold">Ingreso</th>
                      </tr>
                    </thead>
                    <tbody>
                      {datos.integrantes.map((i) => (
                        <tr key={i.id} className="break-inside-avoid border-b border-linea last:border-0">
                          <td className={`${TD} font-bold`}>{nombreDe(i)}</td>
                          <td className={TD}>{i.tipo}</td>
                          <td className={TD}>{i.estado}</td>
                          <td className={TD}>{i.telefono || "—"}</td>
                          <td className="whitespace-nowrap py-2 text-tinta">{fechaCorta(i.fecha_ingreso)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-4 text-right text-base font-black text-tinta">
                Integrantes activos: {integrantesActivos}{" "}
                <span className="text-sm font-bold text-tenue">({datos.integrantes.length} en total)</span>
              </p>
            </Tarjeta>
          )}

          {activa("asistencias") && (
            <>
              <Tarjeta titulo="Actividades de la temporada">
                {actividadesT.length === 0 ? (
                  <p className="text-tenue">No hay actividades para los filtros seleccionados.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-linea text-tenue">
                          <th className={TH}>Fecha</th>
                          <th className={TH}>Tipo</th>
                          <th className={TH}>Actividad</th>
                          <th className="py-2 text-right font-bold">Asistencias</th>
                        </tr>
                      </thead>
                      <tbody>
                        {actividadesT.map((a) => (
                          <tr key={a.id} className="break-inside-avoid border-b border-linea last:border-0">
                            <td className={`${TD} whitespace-nowrap`}>{fechaCorta(a.fecha)}</td>
                            <td className={TD}>{a.tipo}</td>
                            <td className={`${TD} font-bold`}>{a.nombre}</td>
                            <td className="py-2 text-right text-tinta">{asistenciasPorActividad.get(a.id) || 0}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className="mt-4 text-right text-base font-black text-tinta">
                  {actividadesT.length} actividades · {asistenciasT.length} asistencias registradas
                </p>
              </Tarjeta>

              <Tarjeta titulo="Asistencia por integrante">
                {filasAsistencia.length === 0 ? (
                  <p className="text-tenue">No hay registros de asistencia para los filtros seleccionados.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-linea text-tenue">
                          <th className={TH}>Integrante</th>
                          <th className={`${TH} text-center`}>Presente</th>
                          <th className={`${TH} text-center`}>Tarde</th>
                          <th className={`${TH} text-center`}>Excusado</th>
                          <th className={`${TH} text-center`}>Ausente</th>
                          <th className={`${TH} text-center`}>Actividades</th>
                          <th className="py-2 text-center font-bold">Asistencia</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filasAsistencia.map((f) => (
                          <tr key={f.integrante.id} className="break-inside-avoid border-b border-linea last:border-0">
                            <td className={`${TD} font-bold`}>{nombreDe(f.integrante)}</td>
                            <td className={`${TD} text-center`}>{f.Presente}</td>
                            <td className={`${TD} text-center`}>{f.Tarde}</td>
                            <td className={`${TD} text-center`}>{f.Excusado}</td>
                            <td className={`${TD} text-center`}>{f.Ausente}</td>
                            <td className={`${TD} text-center`}>{f.total}</td>
                            <td className="py-2 text-center font-bold text-tinta">{porcentajeDe(f.asistio, f.total)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className="mt-3 text-right text-xs text-tenue">La asistencia cuenta como presentes los estados Presente y Tarde.</p>
              </Tarjeta>
            </>
          )}
        </div>
      )}
    </div>
  );
}

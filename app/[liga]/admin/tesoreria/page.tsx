"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLiga } from "@/app/components/LigaContext";
import { useRol } from "@/app/components/admin/RolContext";
import NavTesoreria from "@/app/components/tesoreria/NavTesoreria";
import TarjetaCifra from "@/app/components/tesoreria/TarjetaCifra";
import { Aviso, Campo, Tarjeta, TituloPagina } from "@/app/components/ui";
import { temporadaActivaDe } from "@/lib/liga";
import { traerTodo } from "@/lib/paginar";
import { supabase } from "@/lib/supabase";
import { useModoApp } from "@/lib/modo-app";
import { calcularResumen, fechaHoyLiga, formatoDinero, puedeVer } from "@/lib/tesoreria";
import type {
  AdminActividadBD,
  AdminAsistenciaBD,
  AdminCuentaBD,
  AdminCuotaBD,
  AdminEgresoBD,
  AdminIngresoBD,
  AdminPagoBD,
} from "@/lib/tipos-db";

type Datos = {
  cuentas: Pick<AdminCuentaBD, "id" | "saldo_inicial" | "activa">[];
  ingresos: Pick<AdminIngresoBD, "temporada_id" | "cuenta_id" | "monto">[];
  egresos: Pick<AdminEgresoBD, "temporada_id" | "cuenta_id" | "monto">[];
  cuotas: Pick<AdminCuotaBD, "id" | "temporada_id" | "monto" | "estado" | "fecha_vencimiento">[];
  pagos: Pick<AdminPagoBD, "cuota_id" | "cuenta_id" | "monto">[];
  integrantesActivos: number;
  actividades: Pick<AdminActividadBD, "id" | "temporada_id" | "fecha">[];
  asistencias: Pick<AdminAsistenciaBD, "actividad_id">[];
};

const VACIO: Datos = {
  cuentas: [],
  ingresos: [],
  egresos: [],
  cuotas: [],
  pagos: [],
  integrantesActivos: 0,
  actividades: [],
  asistencias: [],
};

export default function TesoreriaPage() {
  const { liga, nombre: nombreLiga, temporadas, ruta } = useLiga();
  const { rolTesoreria, esAdministrador } = useRol();
  const modoApp = useModoApp();
  const verFinanzas = puedeVer(rolTesoreria, "finanzas");
  const verOperacion = puedeVer(rolTesoreria, "operacion");

  const [temporadaId, setTemporadaId] = useState<number | null>(() => temporadaActivaDe(temporadas)?.id ?? null);
  const [datos, setDatos] = useState<Datos>(VACIO);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!rolTesoreria) return;
    let vigente = true;
    async function cargar() {
      const idLiga = liga.id;
      const nuevo: Datos = { ...VACIO };
      const fallos: unknown[] = [];

      if (verFinanzas) {
        const [cuentas, ingresos, egresos, cuotas, pagos] = await Promise.all([
          traerTodo<Datos["cuentas"][number]>((d, h) =>
            supabase.from("admin_cuentas").select("id, saldo_inicial, activa").eq("liga_id", idLiga).order("id").range(d, h)
          ),
          traerTodo<Datos["ingresos"][number]>((d, h) =>
            supabase.from("admin_ingresos").select("temporada_id, cuenta_id, monto").eq("liga_id", idLiga).order("id").range(d, h)
          ),
          traerTodo<Datos["egresos"][number]>((d, h) =>
            supabase.from("admin_egresos").select("temporada_id, cuenta_id, monto").eq("liga_id", idLiga).order("id").range(d, h)
          ),
          traerTodo<Datos["cuotas"][number]>((d, h) =>
            supabase
              .from("admin_cuotas")
              .select("id, temporada_id, monto, estado, fecha_vencimiento")
              .eq("liga_id", idLiga)
              .order("id")
              .range(d, h)
          ),
          traerTodo<Datos["pagos"][number]>((d, h) =>
            supabase.from("admin_pagos").select("cuota_id, cuenta_id, monto").eq("liga_id", idLiga).order("id").range(d, h)
          ),
        ]);
        for (const r of [cuentas, ingresos, egresos, cuotas, pagos]) if (r.error) fallos.push(r.error);
        nuevo.cuentas = cuentas.data ?? [];
        nuevo.ingresos = ingresos.data ?? [];
        nuevo.egresos = egresos.data ?? [];
        nuevo.cuotas = cuotas.data ?? [];
        nuevo.pagos = pagos.data ?? [];
      }

      if (verOperacion) {
        const [integrantes, actividades, asistencias] = await Promise.all([
          supabase
            .from("admin_integrantes")
            .select("id", { count: "exact", head: true })
            .eq("liga_id", idLiga)
            .eq("estado", "Activo"),
          traerTodo<Datos["actividades"][number]>((d, h) =>
            supabase.from("admin_actividades").select("id, temporada_id, fecha").eq("liga_id", idLiga).order("id").range(d, h)
          ),
          traerTodo<Datos["asistencias"][number]>((d, h) =>
            supabase.from("admin_asistencias").select("id, actividad_id").eq("liga_id", idLiga).order("id").range(d, h)
          ),
        ]);
        for (const r of [integrantes, actividades, asistencias]) if (r.error) fallos.push(r.error);
        nuevo.integrantesActivos = integrantes.count ?? 0;
        nuevo.actividades = actividades.data ?? [];
        nuevo.asistencias = asistencias.data ?? [];
      }

      if (!vigente) return;
      if (fallos.length > 0) console.error("Error cargando la tesorería:", fallos[0]);
      setError(fallos.length > 0 ? "No se pudieron cargar todos los datos de la tesorería." : "");
      setDatos(nuevo);
      setCargando(false);
    }
    void cargar();
    return () => {
      vigente = false;
    };
  }, [liga.id, rolTesoreria, verFinanzas, verOperacion]);

  const resumen = useMemo(
    () => calcularResumen({ ...datos, temporadaId, hoy: fechaHoyLiga() }),
    [datos, temporadaId]
  );

  const operacion = useMemo(() => {
    const deLaTemporada = datos.actividades.filter((a) => !temporadaId || a.temporada_id === temporadaId);
    const ids = new Set(deLaTemporada.map((a) => a.id));
    return {
      actividades: deLaTemporada.length,
      proximas: deLaTemporada.filter((a) => (a.fecha ?? "") >= fechaHoyLiga()).length,
      asistencias: datos.asistencias.filter((a) => ids.has(a.actividad_id)).length,
    };
  }, [datos.actividades, datos.asistencias, temporadaId]);

  if (!rolTesoreria) {
    return (
      <div className="mx-auto max-w-4xl">
        <TituloPagina>Tesorería</TituloPagina>
        <Aviso tipo="info">
          {modoApp
            ? `Tu cuenta no tiene un rol de tesorería en ${nombreLiga}, o el plan de la liga no la incluye.`
            : `La tesorería es una función de Quinteto Liga Pro, o tu cuenta no tiene un rol de tesorería en ${nombreLiga}.`}
          {esAdministrador && (
            <>
              {" "}
              <Link href={ruta("/admin/plan")} className="font-bold underline">
                Ver mi plan
              </Link>
            </>
          )}
        </Aviso>
      </div>
    );
  }

  const temporada = temporadas.find((t) => t.id === temporadaId) ?? null;
  const sinMovimientos =
    !cargando &&
    (!verFinanzas || !resumen.hayMovimientos) &&
    (!verOperacion || (datos.integrantesActivos === 0 && operacion.actividades === 0));

  return (
    <div className="mx-auto max-w-5xl">
      <TituloPagina
        subtitulo={temporada ? (/^temporada\b/i.test(temporada.nombre) ? temporada.nombre : `Temporada ${temporada.nombre}`) : "Sin temporada"}
        acciones={
          temporadas.length > 0 && (
            <Campo
              etiqueta="Temporada"
              como="select"
              value={temporadaId ?? ""}
              onChange={(e) => setTemporadaId(Number(e.target.value))}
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
        Tesorería
      </TituloPagina>

      <NavTesoreria />

      {error && (
        <div className="mb-4">
          <Aviso tipo="error">{error}</Aviso>
        </div>
      )}

      {cargando ? (
        <p className="text-tenue">Cargando la tesorería…</p>
      ) : (
        <div className="space-y-6">
          {sinMovimientos && <Aviso tipo="info">Todavía no hay movimientos en esta temporada.</Aviso>}

          {verFinanzas && (
            <Tarjeta titulo="Finanzas">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <TarjetaCifra titulo="Dinero disponible" valor={formatoDinero(resumen.dineroDisponible)} detalle="En las cuentas activas" />
                <TarjetaCifra titulo="Ingresos de la temporada" valor={formatoDinero(resumen.ingresos)} />
                <TarjetaCifra titulo="Pagos de cuotas" valor={formatoDinero(resumen.pagosCuotas)} />
                <TarjetaCifra titulo="Egresos de la temporada" valor={formatoDinero(resumen.egresos)} />
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <TarjetaCifra titulo="Balance de la temporada" valor={formatoDinero(resumen.balance)} alerta={resumen.balance < 0} />
                <TarjetaCifra
                  titulo="Cuotas pendientes"
                  valor={resumen.cuotasPendientes}
                  detalle={`${formatoDinero(resumen.montoPendiente)} por cobrar`}
                />
                <TarjetaCifra titulo="Cuotas vencidas" valor={resumen.cuotasVencidas} alerta={resumen.cuotasVencidas > 0} />
                <TarjetaCifra titulo="Cobranza" valor={`${resumen.cobranza}%`} />
              </div>
            </Tarjeta>
          )}

          {verOperacion && (
            <Tarjeta titulo="Operación">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <TarjetaCifra titulo="Integrantes activos" valor={datos.integrantesActivos} />
                <TarjetaCifra titulo="Actividades de la temporada" valor={operacion.actividades} />
                <TarjetaCifra titulo="Próximas actividades" valor={operacion.proximas} />
                <TarjetaCifra titulo="Asistencias registradas" valor={operacion.asistencias} />
              </div>
            </Tarjeta>
          )}
        </div>
      )}
    </div>
  );
}

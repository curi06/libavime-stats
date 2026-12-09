"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLiga } from "@/app/components/LigaContext";
import { useRol } from "@/app/components/admin/RolContext";
import NavTesoreria from "@/app/components/tesoreria/NavTesoreria";
import TarjetaCifra from "@/app/components/tesoreria/TarjetaCifra";
import { Aviso, Boton, Campo, Tarjeta, TituloPagina } from "@/app/components/ui";
import { temporadaActivaDe } from "@/lib/liga";
import { traerTodo } from "@/lib/paginar";
import { traducirErrorPlan } from "@/lib/planes";
import { supabase } from "@/lib/supabase";
import { ESTADOS_ASISTENCIA, fechaCorta, porcentajeDe, puedeEscribir, puedeVer } from "@/lib/tesoreria";
import type { AdminActividadBD, AdminAsistenciaBD, AdminIntegranteBD } from "@/lib/tipos-db";

type Mensaje = { tipo: "exito" | "error"; texto: string } | null;
type Estado = AdminAsistenciaBD["estado"];
type Actividad = Pick<AdminActividadBD, "id" | "nombre" | "tipo" | "fecha" | "hora" | "lugar">;
type Integrante = Pick<AdminIntegranteBD, "id" | "nombre" | "apellido" | "telefono" | "tipo">;
type Registro = { estado: Estado; observacion: string };

const nombreDe = (i: Pick<Integrante, "nombre" | "apellido">) => `${i.nombre} ${i.apellido || ""}`.trim();

// Color del estado elegido (se usan los colores semánticos del diseño, no los de un equipo).
const CLASE_ESTADO: Record<Estado, string> = {
  Presente: "border-green-300 bg-green-50 text-green-800",
  Ausente: "border-red-300 bg-red-50 text-red-800",
  Excusado: "border-yellow-300 bg-yellow-50 text-yellow-800",
  Tarde: "border-orange-300 bg-orange-50 text-orange-800",
};

export default function AsistenciasPage() {
  const { liga, temporadas, ruta } = useLiga();
  const { rolTesoreria } = useRol();
  const ver = puedeVer(rolTesoreria, "operacion");
  const escribir = puedeEscribir(rolTesoreria, "operacion");

  const [temporadaId, setTemporadaId] = useState<number | null>(() => temporadaActivaDe(temporadas)?.id ?? null);
  const [actividades, setActividades] = useState<Actividad[]>([]);
  const [integrantes, setIntegrantes] = useState<Integrante[]>([]);
  const [actividadId, setActividadId] = useState("");
  const [registros, setRegistros] = useState<Record<number, Registro>>({});
  const [busqueda, setBusqueda] = useState("");
  const [cargando, setCargando] = useState(true);
  const [cargandoAsistencia, setCargandoAsistencia] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState<Mensaje>(null);

  const cargar = useCallback(async () => {
    const id = liga.id;
    const [a, n] = await Promise.all([
      temporadaId
        ? traerTodo<Actividad>((d, h) =>
            supabase
              .from("admin_actividades")
              .select("id, nombre, tipo, fecha, hora, lugar")
              .eq("liga_id", id)
              .eq("temporada_id", temporadaId)
              .order("fecha", { ascending: false })
              .order("hora", { ascending: false })
              .order("id", { ascending: false })
              .range(d, h)
          )
        : Promise.resolve({ data: [] as Actividad[], error: null }),
      traerTodo<Integrante>((d, h) =>
        supabase
          .from("admin_integrantes")
          .select("id, nombre, apellido, telefono, tipo")
          .eq("liga_id", id)
          .eq("estado", "Activo")
          .order("nombre")
          .order("apellido")
          .order("id")
          .range(d, h)
      ),
    ]);
    if (a.error || n.error) {
      console.error("Error cargando las asistencias:", a.error ?? n.error);
      setMensaje({ tipo: "error", texto: "No se pudieron cargar todos los datos de las asistencias." });
    }
    setActividades(a.data ?? []);
    setIntegrantes(n.data ?? []);
    setCargando(false);
  }, [liga.id, temporadaId]);

  useEffect(() => {
    if (!ver) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial desde la API
    void cargar();
  }, [ver, cargar]);

  // Estado inicial: todos presentes, salvo lo ya guardado de la actividad elegida.
  async function elegirActividad(valor: string) {
    setActividadId(valor);
    setMensaje(null);
    setBusqueda("");
    setRegistros({});
    if (!valor) return;
    if (!actividades.some((a) => a.id === Number(valor))) {
      setMensaje({ tipo: "error", texto: "La actividad no pertenece a esta liga." });
      return;
    }
    setCargandoAsistencia(true);
    const { data, error } = await traerTodo<Pick<AdminAsistenciaBD, "integrante_id" | "estado" | "observacion">>((d, h) =>
      supabase
        .from("admin_asistencias")
        .select("integrante_id, estado, observacion")
        .eq("liga_id", liga.id)
        .eq("actividad_id", Number(valor))
        .order("id")
        .range(d, h)
    );
    if (error) {
      console.error(error);
      setMensaje({ tipo: "error", texto: "No se pudo cargar la asistencia de esta actividad." });
    }
    const inicial: Record<number, Registro> = {};
    integrantes.forEach((i) => (inicial[i.id] = { estado: "Presente", observacion: "" }));
    (data ?? []).forEach((r) => (inicial[r.integrante_id] = { estado: r.estado, observacion: r.observacion || "" }));
    setRegistros(inicial);
    setCargandoAsistencia(false);
  }

  function cambiar(integranteId: number, cambio: Partial<Registro>) {
    setRegistros((actual) => ({
      ...actual,
      [integranteId]: { ...(actual[integranteId] ?? { estado: "Presente", observacion: "" }), ...cambio },
    }));
  }

  function marcarTodos(estado: Estado) {
    setRegistros((actual) => {
      const siguiente = { ...actual };
      integrantes.forEach((i) => (siguiente[i.id] = { ...(siguiente[i.id] ?? { observacion: "" }), estado }));
      return siguiente;
    });
    setMensaje({ tipo: "exito", texto: `Todos los integrantes fueron marcados como ${estado.toLowerCase()}s. Falta guardar.` });
  }

  async function guardar() {
    if (!actividadId) {
      setMensaje({ tipo: "error", texto: "Selecciona una actividad primero." });
      return;
    }
    setGuardando(true);
    setMensaje(null);
    const filas = integrantes.map((i) => ({
      actividad_id: Number(actividadId),
      integrante_id: i.id,
      estado: registros[i.id]?.estado ?? "Presente",
      observacion: registros[i.id]?.observacion.trim() || null,
      liga_id: liga.id,
    }));
    const { error } = await supabase.from("admin_asistencias").upsert(filas, { onConflict: "actividad_id,integrante_id" });
    setGuardando(false);
    if (error) {
      console.error(error);
      setMensaje({ tipo: "error", texto: traducirErrorPlan(error) });
      return;
    }
    await elegirActividad(actividadId);
    setMensaje({ tipo: "exito", texto: "Asistencia guardada correctamente." });
  }

  const actividad = actividades.find((a) => a.id === Number(actividadId));
  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return integrantes;
    return integrantes.filter((i) => `${nombreDe(i)} ${i.tipo}`.toLowerCase().includes(q));
  }, [integrantes, busqueda]);
  const conteo = useMemo(() => {
    const c: Record<Estado, number> = { Presente: 0, Ausente: 0, Excusado: 0, Tarde: 0 };
    integrantes.forEach((i) => c[registros[i.id]?.estado ?? "Presente"]++);
    return c;
  }, [integrantes, registros]);

  if (!ver) {
    return (
      <div className="mx-auto max-w-4xl">
        <TituloPagina>Asistencias</TituloPagina>
        <NavTesoreria />
        <Aviso tipo="info">Tu rol no tiene acceso a la operación de la tesorería.</Aviso>
      </div>
    );
  }

  const bloqueado = !escribir || guardando || cargandoAsistencia;

  return (
    <div className="mx-auto max-w-6xl">
      <TituloPagina
        subtitulo="Registra y controla la asistencia de los integrantes activos"
        acciones={
          temporadas.length > 0 && (
            <Campo
              etiqueta="Temporada"
              como="select"
              value={temporadaId ?? ""}
              onChange={(e) => {
                setTemporadaId(Number(e.target.value));
                void elegirActividad("");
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
        Asistencias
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
          <Aviso tipo="info">Esta liga todavía no tiene temporadas. Crea una para registrar actividades y asistencias.</Aviso>
        </div>
      )}

      {!escribir && (
        <div className="mb-4">
          <Aviso tipo="info">Tu rol puede consultar las asistencias, pero no modificarlas.</Aviso>
        </div>
      )}

      <div className="space-y-6">
        <Tarjeta titulo="Seleccionar actividad">
          <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
            <Campo
              etiqueta="Actividad"
              como="select"
              value={actividadId}
              disabled={cargando || actividades.length === 0}
              onChange={(e) => void elegirActividad(e.target.value)}
              ayuda={
                !cargando && actividades.length === 0
                  ? "No hay actividades en esta temporada. Créalas en la pestaña Actividades."
                  : undefined
              }
            >
              <option value="">Selecciona una actividad…</option>
              {actividades.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.tipo} — {a.nombre} — {fechaCorta(a.fecha)}
                </option>
              ))}
            </Campo>
            {actividad && (
              <div className="rounded-lg bg-fondo px-4 py-3 text-sm lg:min-w-[260px]">
                <p className="font-bold text-tinta">{actividad.nombre}</p>
                <p className="text-tenue">{actividad.tipo}</p>
                <p className="text-tenue">
                  {fechaCorta(actividad.fecha)}
                  {actividad.hora ? ` · ${actividad.hora.slice(0, 5)}` : ""}
                </p>
                {actividad.lugar && <p className="text-tenue">{actividad.lugar}</p>}
              </div>
            )}
          </div>
        </Tarjeta>

        {actividad && (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <TarjetaCifra titulo="Presentes" valor={conteo.Presente} detalle={porcentajeDe(conteo.Presente, integrantes.length)} />
              <TarjetaCifra titulo="Ausentes" valor={conteo.Ausente} detalle={porcentajeDe(conteo.Ausente, integrantes.length)} />
              <TarjetaCifra titulo="Excusados" valor={conteo.Excusado} detalle={porcentajeDe(conteo.Excusado, integrantes.length)} />
              <TarjetaCifra titulo="Tarde" valor={conteo.Tarde} detalle={porcentajeDe(conteo.Tarde, integrantes.length)} />
            </div>

            <Tarjeta
              titulo="Lista de integrantes"
              acciones={
                escribir && (
                  <Boton onClick={() => void guardar()} cargando={guardando} disabled={bloqueado}>
                    Guardar asistencia
                  </Boton>
                )
              }
            >
              <div className="mb-4 flex flex-wrap items-end gap-3">
                <div className="min-w-0 sm:w-72">
                  <Campo
                    etiqueta="Buscar integrante"
                    type="search"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    placeholder="Nombre o tipo"
                    ayuda={`Mostrando ${filtrados.length} de ${integrantes.length} integrantes activos`}
                  />
                </div>
                {escribir && (
                  <>
                    <Boton variante="secundario" onClick={() => marcarTodos("Presente")} disabled={bloqueado}>
                      Todos presentes
                    </Boton>
                    <Boton variante="secundario" onClick={() => marcarTodos("Ausente")} disabled={bloqueado}>
                      Todos ausentes
                    </Boton>
                  </>
                )}
              </div>

              {cargandoAsistencia ? (
                <p className="text-tenue">Cargando la asistencia…</p>
              ) : filtrados.length === 0 ? (
                <p className="text-tenue">
                  {integrantes.length === 0
                    ? "No hay integrantes activos. Agrégalos en la pestaña Integrantes antes de registrar asistencia."
                    : "No hay integrantes que coincidan con la búsqueda."}
                </p>
              ) : (
                <ul className="divide-y divide-linea">
                  {filtrados.map((i, indice) => {
                    const r = registros[i.id] ?? { estado: "Presente" as Estado, observacion: "" };
                    return (
                      <li key={i.id} className="flex flex-col gap-3 py-4 xl:flex-row xl:items-center">
                        <div className="min-w-0 xl:w-[260px]">
                          <p className="truncate font-bold text-tinta">
                            {indice + 1}. {nombreDe(i)}
                          </p>
                          <p className="text-xs text-tenue">
                            {i.tipo}
                            {i.telefono ? ` · ${i.telefono}` : ""}
                          </p>
                        </div>
                        <div role="group" aria-label={`Asistencia de ${nombreDe(i)}`} className="grid flex-1 grid-cols-2 gap-2 md:grid-cols-4">
                          {ESTADOS_ASISTENCIA.map((e) => (
                            <button
                              key={e}
                              type="button"
                              onClick={() => cambiar(i.id, { estado: e })}
                              disabled={bloqueado}
                              aria-pressed={r.estado === e}
                              className={`min-h-11 rounded-lg border px-3 py-2 text-sm font-bold transition disabled:cursor-not-allowed ${
                                r.estado === e ? CLASE_ESTADO[e] : "border-linea bg-superficie text-tenue hover:text-tinta"
                              }`}
                            >
                              {e}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          aria-label={`Observación de ${nombreDe(i)}`}
                          value={r.observacion}
                          onChange={(ev) => cambiar(i.id, { observacion: ev.target.value })}
                          placeholder="Observación (opcional)"
                          disabled={bloqueado}
                          className="w-full rounded-lg border border-linea-fuerte bg-superficie px-3 py-2.5 text-sm text-tinta focus:border-liga disabled:opacity-60 xl:w-[240px]"
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </Tarjeta>
          </>
        )}

        {!actividad && !cargando && actividades.length === 0 && temporadaId && (
          <Aviso tipo="info">
            No hay actividades en esta temporada.{" "}
            <Link href={ruta("/admin/tesoreria/actividades")} className="font-bold underline">
              Ir a Actividades
            </Link>
          </Aviso>
        )}
      </div>
    </div>
  );
}

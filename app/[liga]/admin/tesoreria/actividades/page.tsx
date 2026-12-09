"use client";

import { Trash2 } from "lucide-react";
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
import { fechaCorta, fechaHoyLiga, puedeEscribir, puedeVer, TIPOS_ACTIVIDAD } from "@/lib/tesoreria";
import type { AdminActividadBD } from "@/lib/tipos-db";

type Mensaje = { tipo: "exito" | "error"; texto: string } | null;
type Errores = Partial<Record<"nombre" | "fecha", string>>;

export default function ActividadesPage() {
  const { liga, temporadas, ruta } = useLiga();
  const { rolTesoreria } = useRol();
  const ver = puedeVer(rolTesoreria, "operacion");
  const escribir = puedeEscribir(rolTesoreria, "operacion");

  const [temporadaId, setTemporadaId] = useState<number | null>(() => temporadaActivaDe(temporadas)?.id ?? null);
  const [actividades, setActividades] = useState<AdminActividadBD[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<Mensaje>(null);

  const [busqueda, setBusqueda] = useState("");
  const [filtroTipo, setFiltroTipo] = useState("");
  const [filtroFecha, setFiltroFecha] = useState<"todas" | "proximas" | "pasadas">("todas");

  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [nombre, setNombre] = useState("");
  const [tipo, setTipo] = useState<string>("Partido");
  const [fecha, setFecha] = useState(() => fechaHoyLiga());
  const [hora, setHora] = useState("");
  const [lugar, setLugar] = useState("");
  const [observacion, setObservacion] = useState("");
  const [errores, setErrores] = useState<Errores>({});
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    const id = liga.id;
    const { data, error } = temporadaId
      ? await traerTodo<AdminActividadBD>((d, h) =>
          supabase
            .from("admin_actividades")
            .select("*")
            .eq("liga_id", id)
            .eq("temporada_id", temporadaId)
            .order("fecha", { ascending: false })
            .order("hora", { ascending: false })
            .order("id", { ascending: false })
            .range(d, h)
        )
      : { data: [] as AdminActividadBD[], error: null };
    if (error) {
      console.error("Error cargando las actividades:", error);
      setMensaje({ tipo: "error", texto: "No se pudieron cargar las actividades." });
    }
    setActividades(data ?? []);
    setCargando(false);
  }, [liga.id, temporadaId]);

  useEffect(() => {
    if (!ver) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial desde la API
    void cargar();
  }, [ver, cargar]);

  function limpiar() {
    setEditandoId(null);
    setNombre("");
    setTipo("Partido");
    setFecha(fechaHoyLiga());
    setHora("");
    setLugar("");
    setObservacion("");
    setErrores({});
  }

  function editar(a: AdminActividadBD) {
    setEditandoId(a.id);
    setNombre(a.nombre);
    setTipo(a.tipo);
    setFecha(a.fecha ?? "");
    setHora(a.hora ? a.hora.slice(0, 5) : "");
    setLugar(a.lugar || "");
    setObservacion(a.observacion || "");
    setErrores({});
    setMensaje(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    setMensaje(null);
    const nuevos: Errores = {};
    if (!nombre.trim()) nuevos.nombre = "Escribe el nombre de la actividad.";
    if (!fecha) nuevos.fecha = "Selecciona la fecha.";
    setErrores(nuevos);
    if (Object.keys(nuevos).length > 0 || !temporadaId) return;

    setGuardando(true);
    const datos = {
      nombre: nombre.trim(),
      tipo,
      fecha,
      hora: hora || null,
      lugar: lugar.trim() || null,
      observacion: observacion.trim() || null,
    };
    const { error } = editandoId
      ? await supabase.from("admin_actividades").update(datos).eq("id", editandoId).eq("liga_id", liga.id)
      : await supabase.from("admin_actividades").insert({ ...datos, temporada_id: temporadaId, liga_id: liga.id });
    setGuardando(false);
    if (error) {
      console.error(error);
      setMensaje({ tipo: "error", texto: traducirErrorPlan(error) });
      return;
    }
    setMensaje({ tipo: "exito", texto: editandoId ? "Actividad actualizada." : "Actividad creada." });
    limpiar();
    await cargar();
  }

  async function borrar(a: AdminActividadBD) {
    if (!window.confirm(`¿Eliminar la actividad "${a.nombre}"? Se borrarán también sus asistencias. Esta acción no se puede deshacer.`)) return;
    setMensaje(null);
    // Primero sus asistencias: no todas las bases borran en cascada.
    const { error: errorAsistencias } = await supabase
      .from("admin_asistencias")
      .delete()
      .eq("actividad_id", a.id)
      .eq("liga_id", liga.id);
    if (errorAsistencias) {
      console.error(errorAsistencias);
      setMensaje({ tipo: "error", texto: traducirErrorPlan(errorAsistencias) });
      return;
    }
    const { error } = await supabase.from("admin_actividades").delete().eq("id", a.id).eq("liga_id", liga.id);
    if (error) {
      console.error(error);
      setMensaje({ tipo: "error", texto: traducirErrorPlan(error) });
      return;
    }
    if (editandoId === a.id) limpiar();
    setMensaje({ tipo: "exito", texto: "Actividad eliminada." });
    await cargar();
  }

  const hoy = fechaHoyLiga();
  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const dia = fechaHoyLiga();
    return actividades.filter((a) => {
      if (filtroTipo && a.tipo !== filtroTipo) return false;
      if (filtroFecha === "proximas" && (a.fecha ?? "") < dia) return false;
      if (filtroFecha === "pasadas" && (a.fecha ?? "") >= dia) return false;
      if (!q) return true;
      return `${a.nombre} ${a.tipo} ${a.lugar ?? ""} ${a.observacion ?? ""}`.toLowerCase().includes(q);
    });
  }, [actividades, busqueda, filtroTipo, filtroFecha]);

  const proximas = actividades.filter((a) => (a.fecha ?? "") >= hoy);
  const proxima = [...proximas].sort((a, b) =>
    (a.fecha ?? "").localeCompare(b.fecha ?? "") || (a.hora ?? "99:99").localeCompare(b.hora ?? "99:99")
  )[0];

  if (!ver) {
    return (
      <div className="mx-auto max-w-4xl">
        <TituloPagina>Actividades</TituloPagina>
        <NavTesoreria />
        <Aviso tipo="info">Tu rol no tiene acceso a la operación de la tesorería.</Aviso>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <TituloPagina
        subtitulo="Programa y controla las actividades de la liga, por temporada"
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
        Actividades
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
          <Aviso tipo="info">Esta liga todavía no tiene temporadas. Crea una para registrar actividades.</Aviso>
        </div>
      )}

      <div className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <TarjetaCifra titulo="Actividades" valor={cargando ? "…" : actividades.length} detalle="De la temporada" />
          <TarjetaCifra titulo="Próximas" valor={cargando ? "…" : proximas.length} detalle="Pendientes de realizar" />
          <TarjetaCifra titulo="Partidos" valor={cargando ? "…" : actividades.filter((a) => a.tipo === "Partido").length} />
          <TarjetaCifra
            titulo="Realizadas"
            valor={cargando ? "…" : actividades.length - proximas.length}
            detalle="Actividades anteriores"
          />
        </div>

        {proxima && (
          <Tarjeta
            titulo="Próxima actividad"
            acciones={
              <Boton href={ruta("/admin/tesoreria/asistencias")} variante="secundario">
                Registrar asistencia
              </Boton>
            }
          >
            <p className="text-lg font-black text-tinta">{proxima.nombre}</p>
            <p className="text-sm text-tenue">
              {[fechaCorta(proxima.fecha), proxima.hora?.slice(0, 5), proxima.lugar, proxima.tipo].filter(Boolean).join(" · ")}
            </p>
          </Tarjeta>
        )}

        {escribir && temporadaId && (
          <Tarjeta titulo={editandoId ? "Editar actividad" : "Nueva actividad"}>
            <form onSubmit={guardar} noValidate className="grid gap-4 md:grid-cols-2">
              <Campo
                etiqueta="Nombre"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej. Partido Jornada 5"
                error={errores.nombre}
              />
              <Campo etiqueta="Tipo de actividad" como="select" value={tipo} onChange={(e) => setTipo(e.target.value)}>
                {TIPOS_ACTIVIDAD.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Campo>
              <Campo etiqueta="Fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} error={errores.fecha} />
              <Campo etiqueta="Hora (opcional)" type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
              <Campo
                etiqueta="Lugar (opcional)"
                value={lugar}
                onChange={(e) => setLugar(e.target.value)}
                placeholder="Ej. Polideportivo"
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
              <div className="flex flex-wrap gap-2 md:col-span-2">
                <Boton type="submit" cargando={guardando}>
                  {editandoId ? "Actualizar actividad" : "Registrar actividad"}
                </Boton>
                {editandoId && (
                  <Boton variante="secundario" onClick={limpiar}>
                    Cancelar edición
                  </Boton>
                )}
              </div>
            </form>
          </Tarjeta>
        )}

        <Tarjeta titulo="Actividades registradas">
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <Campo
              etiqueta="Buscar"
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Nombre, lugar o tipo"
            />
            <Campo etiqueta="Tipo" como="select" value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)}>
              <option value="">Todos los tipos</option>
              {TIPOS_ACTIVIDAD.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Campo>
            <Campo
              etiqueta="Fecha"
              como="select"
              value={filtroFecha}
              onChange={(e) => setFiltroFecha(e.target.value as "todas" | "proximas" | "pasadas")}
            >
              <option value="todas">Todas las fechas</option>
              <option value="proximas">Próximas</option>
              <option value="pasadas">Pasadas</option>
            </Campo>
          </div>

          {cargando ? (
            <p className="text-tenue">Cargando las actividades…</p>
          ) : filtradas.length === 0 ? (
            <p className="text-tenue">No hay actividades para mostrar.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead>
                  <tr className="border-b border-linea text-tenue">
                    <th className="py-2 pr-3 font-bold">Fecha</th>
                    <th className="py-2 pr-3 font-bold">Hora</th>
                    <th className="py-2 pr-3 font-bold">Tipo</th>
                    <th className="py-2 pr-3 font-bold">Nombre</th>
                    <th className="py-2 pr-3 font-bold">Lugar</th>
                    <th className="py-2 pr-3 font-bold">Observación</th>
                    {escribir && <th className="py-2 font-bold">Acciones</th>}
                  </tr>
                </thead>
                <tbody>
                  {filtradas.map((a) => (
                    <tr key={a.id} className="border-b border-linea last:border-0">
                      <td className="whitespace-nowrap py-3 pr-3 text-tinta">{fechaCorta(a.fecha)}</td>
                      <td className="py-3 pr-3 text-tinta">{a.hora ? a.hora.slice(0, 5) : "—"}</td>
                      <td className="py-3 pr-3 text-tinta">{a.tipo}</td>
                      <td className="py-3 pr-3 font-bold text-tinta">{a.nombre}</td>
                      <td className="py-3 pr-3 text-tinta">{a.lugar || "—"}</td>
                      <td className="max-w-[260px] py-3 pr-3 text-tenue">{a.observacion || "—"}</td>
                      {escribir && (
                        <td className="py-3">
                          <div className="flex flex-wrap gap-2">
                            <Boton variante="secundario" onClick={() => editar(a)} aria-label={`Editar ${a.nombre}`}>
                              Editar
                            </Boton>
                            <Boton variante="peligro" onClick={() => void borrar(a)} aria-label={`Eliminar ${a.nombre}`}>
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
            <p className="mt-4 text-right text-sm font-bold text-tenue">{filtradas.length} actividades encontradas</p>
          )}
        </Tarjeta>
      </div>
    </div>
  );
}

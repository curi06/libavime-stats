"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Clock, Lock, MapPin, Pencil, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { traducirErrorPlan } from "@/lib/planes";
import { useLiga } from "@/app/components/LigaContext";
import { Aviso, Boton, Campo, TituloPagina } from "@/app/components/ui";
import { SoloLectura, useRol } from "@/app/components/admin/RolContext";
import {
  ORDEN_TIPOS_ACTIVIDAD,
  TIPOS_ACTIVIDAD,
  agruparPorMes,
  anioDe,
  horaCorta,
  rangoFechas,
  type TipoActividad,
} from "@/lib/actividades";
import type { ActividadLigaBD } from "@/lib/tipos-db";

type Formulario = {
  tipo: TipoActividad;
  titulo: string;
  fecha_inicio: string;
  fecha_fin: string;
  hora: string;
  lugar: string;
  descripcion: string;
  rival: string;
  resultado: string;
  publica: boolean;
};

const VACIO: Formulario = {
  tipo: "otro",
  titulo: TIPOS_ACTIVIDAD.otro.titulo,
  fecha_inicio: "",
  fecha_fin: "",
  hora: "",
  lugar: "",
  descripcion: "",
  rival: "",
  resultado: "",
  publica: true,
};

export default function ActividadesPage() {
  const { liga } = useLiga();
  const { esAdministrador } = useRol();
  const anioActual = new Date().getFullYear();
  const [actividades, setActividades] = useState<ActividadLigaBD[]>([]);
  const [anio, setAnio] = useState(anioActual);
  const [form, setForm] = useState<Formulario>(VACIO);
  const [editando, setEditando] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase
      .from("actividades_liga")
      .select("*")
      .eq("liga_id", liga.id)
      .order("fecha_inicio", { ascending: true })
      .order("id");
    if (e) return setError(traducirErrorPlan(e));
    setActividades((data ?? []) as ActividadLigaBD[]);
  }, [liga.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    void cargar();
  }, [cargar]);

  const anios = Array.from(new Set([anioActual, ...actividades.map((a) => anioDe(a.fecha_inicio))])).sort((x, y) => x - y);
  const meses = agruparPorMes(actividades.filter((a) => anioDe(a.fecha_inicio) === anio));

  function cambiarTipo(tipo: TipoActividad) {
    // Propone el título solo si está vacío o es el sugerido de otro tipo.
    const esSugerido = ORDEN_TIPOS_ACTIVIDAD.some((t) => TIPOS_ACTIVIDAD[t].titulo === form.titulo);
    setForm({ ...form, tipo, titulo: !form.titulo.trim() || esSugerido ? TIPOS_ACTIVIDAD[tipo].titulo : form.titulo });
  }

  function empezarEdicion(a: ActividadLigaBD) {
    setEditando(a.id);
    setError("");
    setMensaje("");
    setForm({
      tipo: a.tipo,
      titulo: a.titulo,
      fecha_inicio: a.fecha_inicio,
      fecha_fin: a.fecha_fin ?? "",
      hora: horaCorta(a.hora),
      lugar: a.lugar ?? "",
      descripcion: a.descripcion ?? "",
      rival: a.rival ?? "",
      resultado: a.resultado ?? "",
      publica: a.publica,
    });
    window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
  }

  function cancelar() {
    setEditando(null);
    setForm(VACIO);
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMensaje("");
    if (!form.titulo.trim()) return setError("Escribe el título de la actividad.");
    if (!form.fecha_inicio) return setError("Elige la fecha de inicio.");
    if (form.fecha_fin && form.fecha_fin < form.fecha_inicio) {
      return setError("La fecha de fin no puede ser anterior al inicio.");
    }
    const esAmistoso = form.tipo === "amistoso";
    const datos = {
      tipo: form.tipo,
      titulo: form.titulo.trim(),
      descripcion: form.descripcion.trim() || null,
      fecha_inicio: form.fecha_inicio,
      fecha_fin: form.fecha_fin || null,
      hora: form.hora || null,
      lugar: form.lugar.trim() || null,
      rival: esAmistoso ? form.rival.trim() || null : null,
      resultado: esAmistoso ? form.resultado.trim() || null : null,
      publica: form.publica,
    };
    setOcupado(true);
    const { error: e1 } = editando
      ? await supabase.from("actividades_liga").update(datos).eq("id", editando).eq("liga_id", liga.id)
      : await supabase.from("actividades_liga").insert({ ...datos, liga_id: liga.id });
    setOcupado(false);
    if (e1) return setError(traducirErrorPlan(e1));
    setMensaje(editando ? "Actividad actualizada." : "Actividad creada.");
    setAnio(anioDe(form.fecha_inicio));
    cancelar();
    void cargar();
  }

  async function borrar(a: ActividadLigaBD) {
    if (!window.confirm(`¿Borrar "${a.titulo}"? Esta acción no se puede deshacer.`)) return;
    setError("");
    setMensaje("");
    setOcupado(true);
    const { error: e1 } = await supabase.from("actividades_liga").delete().eq("id", a.id).eq("liga_id", liga.id);
    setOcupado(false);
    if (e1) return setError(traducirErrorPlan(e1));
    if (editando === a.id) cancelar();
    setMensaje("Actividad borrada.");
    void cargar();
  }

  return (
    <div className="mx-auto max-w-3xl">
      <TituloPagina subtitulo="Aniversario, torneos, viajes y amistosos del año. Pueden ser públicas o solo para miembros.">
        Actividades
      </TituloPagina>

      <SoloLectura />

      {error && <div className="mb-4"><Aviso tipo="error">{error}</Aviso></div>}
      {mensaje && <div className="mb-4"><Aviso tipo="exito">{mensaje}</Aviso></div>}

      <div className="mb-4 max-w-xs">
        <Campo etiqueta="Año" como="select" value={anio} onChange={(e) => setAnio(Number(e.target.value))}>
          {anios.map((y) => <option key={y} value={y}>{y}</option>)}
        </Campo>
      </div>

      {meses.length === 0 ? (
        <p className="rounded-xl border border-linea bg-superficie p-6 text-tenue">No hay actividades para {anio}.</p>
      ) : (
        <div className="space-y-6">
          {meses.map((m) => (
            <section key={m.mes} aria-labelledby={`mes-${m.mes}`}>
              <h2 id={`mes-${m.mes}`} className="mb-2 text-lg font-extrabold capitalize text-tinta">{m.nombre}</h2>
              <ul className="divide-y divide-linea overflow-hidden rounded-xl border border-linea bg-superficie">
                {m.items.map((a) => {
                  const Icono = TIPOS_ACTIVIDAD[a.tipo]?.icono ?? CalendarDays;
                  return (
                    <li key={a.id} className="flex flex-col gap-3 p-4 md:flex-row md:items-start md:justify-between">
                      <div className="flex min-w-0 gap-3">
                        <Icono size={22} aria-hidden="true" className="mt-0.5 shrink-0 text-tenue" />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-tenue">{rangoFechas(a.fecha_inicio, a.fecha_fin)}</p>
                          <p className="font-bold text-tinta">
                            {a.titulo}
                            {!a.publica && (
                              <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-fondo px-2 py-0.5 align-middle text-xs font-semibold text-tinta">
                                <Lock size={12} aria-hidden="true" />Solo miembros
                              </span>
                            )}
                          </p>
                          <p className="flex flex-wrap gap-x-4 text-sm text-tenue">
                            {a.lugar && <span className="inline-flex items-center gap-1.5"><MapPin size={14} aria-hidden="true" />{a.lugar}</span>}
                            {a.hora && <span className="inline-flex items-center gap-1.5"><Clock size={14} aria-hidden="true" />{horaCorta(a.hora)}</span>}
                          </p>
                          {a.tipo === "amistoso" && (a.rival || a.resultado) && (
                            <p className="text-sm text-tinta">
                              {a.rival && <>Rival: {a.rival}</>}
                              {a.rival && a.resultado && " · "}
                              {a.resultado && <>Resultado: {a.resultado}</>}
                            </p>
                          )}
                        </div>
                      </div>
                      {esAdministrador && (
                        <div className="flex shrink-0 gap-2">
                          <Boton variante="secundario" disabled={ocupado} onClick={() => empezarEdicion(a)} aria-label={`Editar ${a.titulo}`}>
                            <Pencil size={16} aria-hidden="true" />Editar
                          </Boton>
                          <Boton variante="peligro" disabled={ocupado} onClick={() => void borrar(a)} aria-label={`Borrar ${a.titulo}`}>
                            <Trash2 size={16} aria-hidden="true" />Borrar
                          </Boton>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {esAdministrador && (
        <form onSubmit={guardar} className="mt-6 rounded-xl border border-linea bg-superficie p-4 md:p-6">
          <h2 className="text-lg font-bold text-tinta">{editando ? "Editar actividad" : "Nueva actividad"}</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <Campo etiqueta="Tipo" como="select" value={form.tipo} onChange={(e) => cambiarTipo(e.target.value as TipoActividad)}>
              {ORDEN_TIPOS_ACTIVIDAD.map((t) => <option key={t} value={t}>{TIPOS_ACTIVIDAD[t].etiqueta}</option>)}
            </Campo>
            <Campo etiqueta="Título" value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} maxLength={120} required />
            <Campo etiqueta="Fecha de inicio" type="date" value={form.fecha_inicio} onChange={(e) => setForm({ ...form, fecha_inicio: e.target.value })} required />
            <Campo etiqueta="Fecha de fin (opcional)" type="date" value={form.fecha_fin} min={form.fecha_inicio || undefined} onChange={(e) => setForm({ ...form, fecha_fin: e.target.value })} ayuda="Para viajes o actividades de varios días." />
            <Campo etiqueta="Hora (opcional)" type="time" value={form.hora} onChange={(e) => setForm({ ...form, hora: e.target.value })} />
            <Campo etiqueta="Lugar (opcional)" value={form.lugar} onChange={(e) => setForm({ ...form, lugar: e.target.value })} maxLength={200} />
            {form.tipo === "amistoso" && (
              <>
                <Campo etiqueta="Rival" value={form.rival} onChange={(e) => setForm({ ...form, rival: e.target.value })} maxLength={120} />
                <Campo etiqueta="Resultado" value={form.resultado} onChange={(e) => setForm({ ...form, resultado: e.target.value })} maxLength={60} ayuda="Por ejemplo: 78–72. Los amistosos no cuentan en las estadísticas." />
              </>
            )}
            <div className="md:col-span-2">
              <Campo etiqueta="Descripción (opcional)" como="textarea" rows={3} value={form.descripcion} onChange={(e) => setForm({ ...form, descripcion: e.target.value })} maxLength={1000} />
            </div>
          </div>
          <label className="mt-4 flex min-h-11 items-center gap-3 font-semibold text-tinta">
            <input type="checkbox" checked={form.publica} onChange={(e) => setForm({ ...form, publica: e.target.checked })} className="h-5 w-5" />
            Visible para todo el público
          </label>
          <p className="text-sm text-tenue">Si la desmarcas, solo la verán los miembros de la liga.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Boton type="submit" cargando={ocupado} textoCargando="Guardando…">
              {editando ? "Guardar cambios" : "Crear actividad"}
            </Boton>
            {editando && <Boton variante="secundario" onClick={cancelar} disabled={ocupado}>Cancelar</Boton>}
          </div>
        </form>
      )}
    </div>
  );
}

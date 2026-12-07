"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { traerTodo } from "@/lib/paginar";
import { traducirErrorPlan } from "@/lib/planes";
import { useLiga } from "@/app/components/LigaContext";
import { Aviso, Boton, Campo, TituloPagina } from "@/app/components/ui";
import { SoloLectura, useRol } from "@/app/components/admin/RolContext";

type Temporada = {
  id: number;
  nombre: string;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  activa: boolean;
};

export default function TemporadasPage() {
  const router = useRouter();
  const { liga, nombre: nombreLiga } = useLiga();
  const { esAdministrador } = useRol();
  const [temporadas, setTemporadas] = useState<Temporada[]>([]);
  const [partidosPorTemporada, setPartidosPorTemporada] = useState<Record<number, number>>({});
  const [nueva, setNueva] = useState({ nombre: `Temporada ${new Date().getFullYear() + 1}`, fecha_inicio: "", fecha_fin: "" });
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const [{ data, error: e1 }, { data: partidos }] = await Promise.all([
      supabase
        .from("admin_temporadas")
        .select("id, nombre, fecha_inicio, fecha_fin, activa")
        .eq("liga_id", liga.id)
        .order("id", { ascending: false }),
      traerTodo((desde, hasta) =>
        supabase.from("partidos").select("temporada_id").eq("liga_id", liga.id)
          .order("id").range(desde, hasta)
      ),
    ]);
    if (e1) return setError(traducirErrorPlan(e1));
    setTemporadas(data ?? []);
    const conteo: Record<number, number> = {};
    (partidos ?? []).forEach((p) => {
      conteo[p.temporada_id] = (conteo[p.temporada_id] ?? 0) + 1;
    });
    setPartidosPorTemporada(conteo);
  }, [liga.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    void cargar();
  }, [cargar]);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMensaje("");
    if (nueva.nombre.trim().length < 3) return setError("Escribe el nombre de la temporada.");
    if (nueva.fecha_inicio && nueva.fecha_fin && nueva.fecha_fin < nueva.fecha_inicio) {
      return setError("La fecha de fin no puede ser anterior al inicio.");
    }
    setOcupado(true);
    const { error: errorCrear } = await supabase.from("admin_temporadas").insert({
      liga_id: liga.id,
      nombre: nueva.nombre.trim(),
      fecha_inicio: nueva.fecha_inicio || null,
      fecha_fin: nueva.fecha_fin || null,
      activa: false,
    });
    setOcupado(false);
    if (errorCrear) return setError(traducirErrorPlan(errorCrear));
    setMensaje(`✅ ${nueva.nombre.trim()} creada. Actívala cuando empiece.`);
    void cargar();
  }

  /** Marca una temporada como la activa: los partidos nuevos se crearán en ella. */
  async function activar(t: Temporada) {
    if (!window.confirm(`¿Activar "${t.nombre}"? Los partidos nuevos se crearán en esta temporada.`)) return;
    setOcupado(true);
    setError("");
    setMensaje("");

    const { error: errorActivar } = await supabase.rpc("activar_temporada", { p_temporada: t.id });
    if (errorActivar) {
      setOcupado(false);
      return setError(
        /administrador/i.test(errorActivar.message)
          ? "Solo los administradores de la liga pueden activar temporadas."
          : /LIMITE_PLAN|SOLO_LECTURA|FUNCION_NO_INCLUIDA/.test(errorActivar.message)
            ? traducirErrorPlan(errorActivar)
            : `No se pudo activar la temporada: ${errorActivar.message}`
      );
    }

    // La página pública muestra el nombre e inicio de la temporada activa.
    const etiqueta = t.nombre.replace(/^temporada\s+/i, "").trim() || t.nombre;
    const { error: errorConfiguracion } = await supabase
      .from("ligas")
      .update({
        // La fecha de inicio se reemplaza siempre: si quedara la de otra
        // temporada, la portada escondería los partidos de esta.
        configuracion: JSON.parse(
          JSON.stringify({
            ...liga.configuracion,
            temporada: etiqueta,
            inicio_temporada: t.fecha_inicio ?? undefined,
          })
        ),
      })
      .eq("id", liga.id);

    setOcupado(false);
    if (errorConfiguracion) {
      void cargar();
      return setError(
        `La temporada se activó, pero no se pudo actualizar la portada de la liga: ${traducirErrorPlan(errorConfiguracion)}`
      );
    }
    setMensaje(`✅ ${t.nombre} es ahora la temporada activa de ${nombreLiga}.`);
    void cargar();
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-3xl">
      <TituloPagina subtitulo="Los partidos nuevos se crean en la temporada activa. Las anteriores quedan guardadas.">
        Temporadas
      </TituloPagina>

      <SoloLectura />

      {error && <div className="mb-4"><Aviso tipo="error">{error}</Aviso></div>}
      {mensaje && <div className="mb-4"><Aviso tipo="exito">{mensaje}</Aviso></div>}

      <section className="overflow-hidden rounded-xl border border-linea bg-superficie">
        {temporadas.length === 0 ? (
          <p className="p-6 text-tenue">Esta liga todavía no tiene temporadas.</p>
        ) : (
          <ul className="divide-y divide-linea">
            {temporadas.map((t) => (
              <li key={t.id} className="flex flex-col gap-3 p-5 md:flex-row md:items-center md:justify-between">
                <div>
                  <p className="font-bold text-tinta">
                    {t.nombre}
                    {t.activa && <span className="ml-2 rounded-full bg-green-100 px-3 py-1 text-xs font-black text-green-900">ACTIVA</span>}
                  </p>
                  <p className="text-sm text-tenue">
                    {t.fecha_inicio ?? "Sin fecha de inicio"} → {t.fecha_fin ?? "en curso"} · {partidosPorTemporada[t.id] ?? 0} partidos
                  </p>
                </div>
                {esAdministrador && !t.activa && (
                  <Boton disabled={ocupado} onClick={() => void activar(t)}>
                    Activar
                  </Boton>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {esAdministrador && (
      <form onSubmit={crear} className="mt-6 rounded-xl border border-linea bg-superficie p-4 md:p-6">
        <h2 className="text-lg font-bold text-tinta">Nueva temporada</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <Campo etiqueta="Nombre" value={nueva.nombre} onChange={(e) => setNueva({ ...nueva, nombre: e.target.value })} maxLength={60} required />
          <Campo etiqueta="Inicio" type="date" value={nueva.fecha_inicio} onChange={(e) => setNueva({ ...nueva, fecha_inicio: e.target.value })} />
          <Campo etiqueta="Fin" type="date" value={nueva.fecha_fin} onChange={(e) => setNueva({ ...nueva, fecha_fin: e.target.value })} />
        </div>
        <Boton type="submit" cargando={ocupado} textoCargando="Guardando…" className="mt-4">
          Crear temporada
        </Boton>
      </form>
      )}
    </div>
  );
}

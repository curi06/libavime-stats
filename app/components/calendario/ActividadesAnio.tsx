"use client";

import { useEffect, useState } from "react";
import { CalendarDays, Clock, Lock, MapPin } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useLiga } from "@/app/components/LigaContext";
import { Aviso, Boton } from "@/app/components/ui";
import {
  TIPOS_ACTIVIDAD,
  agruparPorMes,
  anioDe,
  horaCorta,
  hoyISO,
  rangoFechas,
} from "@/lib/actividades";
import type { ActividadLigaBD } from "@/lib/tipos-db";

/** Fecha de la actividad con su año (sin repetirlo si el rango ya lo incluye). */
function fechaConAnio(a: ActividadLigaBD) {
  // En mitad de la frase el día va en minúscula: "…, jueves 13 de mayo de 2027".
  const rango = rangoFechas(a.fecha_inicio, a.fecha_fin);
  const texto = rango.charAt(0).toLowerCase() + rango.slice(1);
  const anio = String(anioDe(a.fecha_inicio));
  return texto.includes(anio) ? texto : `${texto} de ${anio}`;
}

function TarjetaActividad({ a, destacada = false }: { a: ActividadLigaBD; destacada?: boolean }) {
  const Icono = TIPOS_ACTIVIDAD[a.tipo]?.icono ?? CalendarDays;
  return (
    <article className={`flex gap-4 rounded-xl border bg-superficie p-4 ${destacada ? "border-liga" : "border-linea"}`}>
      <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-liga text-liga-texto">
        <Icono size={22} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-liga">{rangoFechas(a.fecha_inicio, a.fecha_fin)}</p>
        <h3 className="text-lg font-extrabold text-tinta">
          {a.titulo}
          {destacada && (
            <span className="ml-2 inline-flex items-center rounded-full bg-liga px-2 py-0.5 align-middle text-xs font-bold text-liga-texto">
              Próxima
            </span>
          )}
          {!a.publica && (
            <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-liga-suave px-2 py-0.5 align-middle text-xs font-semibold text-tinta">
              <Lock size={12} aria-hidden="true" />Solo miembros
            </span>
          )}
        </h3>
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-tenue">
          {a.lugar && (
            <span className="inline-flex items-center gap-1.5">
              <MapPin size={14} aria-hidden="true" />{a.lugar}
            </span>
          )}
          {a.hora && (
            <span className="inline-flex items-center gap-1.5">
              <Clock size={14} aria-hidden="true" />{horaCorta(a.hora)}
            </span>
          )}
        </p>
        {a.tipo === "amistoso" && (a.rival || a.resultado) && (
          <p className="mt-1 text-sm font-semibold text-tinta">
            {a.rival && <>Rival: {a.rival}</>}
            {a.rival && a.resultado && " · "}
            {a.resultado && <>Resultado: {a.resultado}</>}
          </p>
        )}
        {a.descripcion && <p className="mt-2 text-sm text-tinta">{a.descripcion}</p>}
      </div>
    </article>
  );
}

export default function ActividadesAnio() {
  const { liga } = useLiga();
  const anioActual = new Date().getFullYear();
  const [actividades, setActividades] = useState<ActividadLigaBD[]>([]);
  const [anio, setAnio] = useState(anioActual);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    async function cargar() {
      const { data, error } = await supabase
        .from("actividades_liga")
        .select("*")
        .eq("liga_id", liga.id)
        .order("fecha_inicio", { ascending: true })
        .order("id");
      if (error) {
        console.error("Error al cargar actividades:", error);
        setError(true);
      } else {
        const lista = (data ?? []) as ActividadLigaBD[];
        setActividades(lista);
        // Abrir en el año de la próxima actividad (si la hay); si no, el actual.
        const siguiente = lista.find((a) => (a.fecha_fin ?? a.fecha_inicio) >= hoyISO());
        if (siguiente) setAnio(anioDe(siguiente.fecha_inicio));
      }
      setCargando(false);
    }
    void cargar();
  }, [intento, liga.id]);

  const anios = Array.from(new Set([anioActual, ...actividades.map((a) => anioDe(a.fecha_inicio))])).sort((x, y) => x - y);
  const delAnio = actividades.filter((a) => anioDe(a.fecha_inicio) === anio);
  const hoy = hoyISO();
  const proxima = actividades.find((a) => (a.fecha_fin ?? a.fecha_inicio) >= hoy);
  const meses = agruparPorMes(delAnio);

  if (cargando) {
    return (
      <p role="status" className="rounded-xl border border-linea bg-superficie p-12 text-center font-semibold text-tenue">
        Cargando actividades…
      </p>
    );
  }

  if (error) {
    return (
      <div className="space-y-3">
        <Aviso tipo="error">No se pudieron cargar las actividades. Revisa tu conexión e inténtalo de nuevo.</Aviso>
        <Boton
          variante="secundario"
          onClick={() => {
            setCargando(true);
            setError(false);
            setIntento((n) => n + 1);
          }}
        >
          Reintentar
        </Boton>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="max-w-xs">
        <label htmlFor="anio-actividades" className="text-sm font-bold text-tinta">Año</label>
        <select
          id="anio-actividades"
          value={anio}
          onChange={(e) => setAnio(Number(e.target.value))}
          className="mt-1.5 w-full rounded-lg border border-linea-fuerte bg-superficie px-3 py-2.5 text-base text-tinta focus:border-liga"
        >
          {anios.map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
      </div>

      {proxima && anioDe(proxima.fecha_inicio) !== anio && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-liga bg-superficie px-4 py-3 text-sm text-tinta">
          <span>
            <strong>Próxima actividad:</strong> {proxima.titulo}, {fechaConAnio(proxima)}
          </span>
          <button
            type="button"
            onClick={() => setAnio(anioDe(proxima.fecha_inicio))}
            className="font-bold text-liga underline underline-offset-4"
          >
            Ver {anioDe(proxima.fecha_inicio)}
          </button>
        </p>
      )}

      {meses.length === 0 ? (
        <div className="rounded-xl border border-linea bg-superficie p-12 text-center">
          <div className="mb-3 flex justify-center text-tenue"><CalendarDays size={40} aria-hidden="true" /></div>
          <p className="text-lg font-bold text-tinta">Todavía no hay actividades publicadas para {anio}.</p>
        </div>
      ) : (
        meses.map((m) => (
          <section key={m.mes} aria-labelledby={`mes-${m.mes}`}>
            <h2 id={`mes-${m.mes}`} className="mb-2 text-xl font-extrabold capitalize text-tinta">{m.nombre}</h2>
            <div className="space-y-3">
              {m.items.map((a) => <TarjetaActividad key={a.id} a={a} destacada={a.id === proxima?.id} />)}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

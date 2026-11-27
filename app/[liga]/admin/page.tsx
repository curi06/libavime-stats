"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import PrimerosPasos from "@/app/components/admin/PrimerosPasos";
import { useLiga } from "@/app/components/LigaContext";

type Partido = {
  id: number;
  equipo_local: string;
  equipo_visitante: string;
  fecha: string | null;
  hora: string | null;
  cancha: string | null;
  puntos_local: number | null;
  puntos_visitante: number | null;
  estado: string | null;
};

const CAMPOS = "id, equipo_local, equipo_visitante, fecha, hora, cancha, puntos_local, puntos_visitante, estado";

/** "2026-11-28" → "sáb 28 nov" */
function fechaCorta(fecha: string | null) {
  if (!fecha) return "Sin fecha";
  const d = new Date(`${fecha}T12:00:00`);
  if (Number.isNaN(d.getTime())) return fecha;
  return d.toLocaleDateString("es-DO", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "");
}

export default function AdminPage() {
  const { liga, ruta, nombre: nombreLiga, temporada, logo, temporadaId, equipo } = useLiga();
  const [totales, setTotales] = useState<{ jugadores: number; equipos: number; partidos: number } | null>(null);
  const [proximos, setProximos] = useState<Partido[]>([]);
  const [resultados, setResultados] = useState<Partido[]>([]);

  useEffect(() => {
    let vigente = true;
    async function cargar() {
      // Partidos de la temporada activa; jugadores y equipos son de la liga.
      const partidos = () => {
        const q = supabase.from("partidos").select(CAMPOS).eq("liga_id", liga.id);
        return temporadaId ? q.eq("temporada_id", temporadaId) : q;
      };
      const contar = (tabla: "jugadores" | "equipos") =>
        supabase.from(tabla).select("id", { count: "exact", head: true }).eq("liga_id", liga.id);
      const contarPartidos = () => {
        const q = supabase.from("partidos").select("id", { count: "exact", head: true }).eq("liga_id", liga.id);
        return temporadaId ? q.eq("temporada_id", temporadaId) : q;
      };

      const [j, e, p, prox, res] = await Promise.all([
        contar("jugadores"),
        contar("equipos"),
        contarPartidos(),
        partidos().neq("estado", "Finalizado").order("fecha", { ascending: true }).order("hora", { ascending: true }).limit(3),
        partidos().eq("estado", "Finalizado").order("fecha", { ascending: false }).limit(5),
      ]);
      if (!vigente) return;
      setTotales({ jugadores: j.count ?? 0, equipos: e.count ?? 0, partidos: p.count ?? 0 });
      setProximos((prox.data ?? []) as Partido[]);
      setResultados((res.data ?? []) as Partido[]);
    }
    void cargar();
    return () => {
      vigente = false;
    };
  }, [liga.id, temporadaId]);

  const siguiente = proximos[0];
  // Sin terminar pero con puntos: la planilla lo está anotando.
  const enCurso = !!siguiente && (siguiente.puntos_local ?? 0) + (siguiente.puntos_visitante ?? 0) > 0;

  const numeros = [
    { texto: "Jugadores", valor: totales?.jugadores, href: "/admin/jugadores", icono: "👤" },
    { texto: "Equipos", valor: totales?.equipos, href: "/admin/equipos", icono: "🛡" },
    { texto: "Partidos", valor: totales?.partidos, href: "/admin/partidos", icono: "📅" },
  ];

  const acciones = [
    { href: "/planilla", icono: "📝", titulo: "Planilla en vivo", detalle: "Anotar un partido" },
    { href: "/admin/partidos", icono: "📅", titulo: "Partidos", detalle: "Calendario y resultados" },
    { href: "/admin/jugadores", icono: "👤", titulo: "Jugadores", detalle: "Plantillas y fotos" },
    { href: "/admin/equipos", icono: "🛡", titulo: "Equipos", detalle: "Nombres, logos y colores" },
    { href: "/admin/instagram", icono: "🎨", titulo: "Instagram", detalle: "Diseños para redes" },
    { href: "/admin/estadisticas", icono: "📈", titulo: "Estadísticas", detalle: "Reportes y PDF" },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Encabezado */}
      <header className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm">
        {/* eslint-disable-next-line @next/next/no-img-element -- logos de origen variable */}
        <img src={logo} alt="" className="h-12 w-12 shrink-0 object-contain" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Panel · Temporada {temporada}
          </p>
          <h1 className="truncate text-xl font-black text-slate-900 md:text-2xl">{nombreLiga}</h1>
        </div>
        <Link
          href={ruta("/")}
          target="_blank"
          className="shrink-0 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
        >
          Ver página ↗
        </Link>
      </header>

      <PrimerosPasos />

      {/* Números */}
      <section className="grid grid-cols-3 gap-3">
        {numeros.map((n) => (
          <Link key={n.texto} href={ruta(n.href)} className="rounded-2xl bg-white p-3 text-center shadow-sm transition hover:shadow-md md:p-5">
            <p className="text-2xl font-black text-slate-900 md:text-4xl">{n.valor ?? "–"}</p>
            <p className="mt-1 text-xs font-bold text-slate-500 md:text-sm">
              {n.icono} {n.texto}
            </p>
          </Link>
        ))}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Próximo partido */}
        <section className="rounded-2xl bg-white p-4 shadow-sm md:p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-black text-slate-900">{enCurso ? "🔴 Partido en curso" : "🏀 Próximo partido"}</h2>
            <Link href={ruta("/admin/partidos")} className="text-sm font-bold text-blue-700">
              Calendario →
            </Link>
          </div>

          {siguiente ? (
            <>
              <div className="mt-4 flex items-center justify-between gap-2">
                <Equipo nombre={siguiente.equipo_local} logo={equipo(siguiente.equipo_local)?.logo} />
                <span className="shrink-0 rounded-lg bg-slate-900 px-2 py-1 text-xs font-black text-white">
                  {enCurso ? `${siguiente.puntos_local ?? 0} - ${siguiente.puntos_visitante ?? 0}` : "VS"}
                </span>
                <Equipo nombre={siguiente.equipo_visitante} logo={equipo(siguiente.equipo_visitante)?.logo} />
              </div>
              <p className="mt-3 text-center text-sm font-semibold text-slate-600">
                📅 {fechaCorta(siguiente.fecha)}
                {siguiente.hora ? ` · 🕒 ${siguiente.hora}` : ""}
                {siguiente.cancha ? ` · 📍 ${siguiente.cancha}` : ""}
              </p>
              <Link
                href={ruta(`/planilla?partido=${siguiente.id}`)}
                className="mt-4 block rounded-xl bg-orange-500 py-3 text-center font-black text-white hover:bg-orange-600"
              >
                {enCurso ? "Continuar en la planilla" : "Abrir en la planilla"}
              </Link>
              {proximos.length > 1 && (
                <ul className="mt-4 space-y-1 border-t pt-3 text-sm text-slate-600">
                  {proximos.slice(1).map((p) => (
                    <li key={p.id} className="flex justify-between gap-2">
                      <span className="truncate">
                        {p.equipo_local} vs {p.equipo_visitante}
                      </span>
                      <span className="shrink-0 text-slate-400">{fechaCorta(p.fecha)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <div className="mt-4 text-center">
              <p className="text-sm text-slate-500">No hay partidos programados.</p>
              <Link href={ruta("/admin/partidos")} className="mt-3 inline-block rounded-xl bg-slate-900 px-4 py-2 text-sm font-black text-white">
                Programar partidos
              </Link>
            </div>
          )}
        </section>

        {/* Últimos resultados */}
        <section className="rounded-2xl bg-white p-4 shadow-sm md:p-5">
          <h2 className="font-black text-slate-900">📊 Últimos resultados</h2>
          {resultados.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">Todavía no hay partidos finalizados.</p>
          ) : (
            <ul className="mt-3 divide-y">
              {resultados.map((p) => {
                const ganaLocal = (p.puntos_local ?? 0) > (p.puntos_visitante ?? 0);
                return (
                  <li key={p.id}>
                    <Link href={ruta(`/resultados/${p.id}`)} className="flex items-center gap-3 py-2.5 hover:bg-slate-50">
                      <div className="min-w-0 flex-1 text-sm">
                        <p className={`truncate ${ganaLocal ? "font-black text-slate-900" : "text-slate-600"}`}>{p.equipo_local}</p>
                        <p className={`truncate ${!ganaLocal ? "font-black text-slate-900" : "text-slate-600"}`}>{p.equipo_visitante}</p>
                      </div>
                      <div className="text-right text-sm tabular-nums">
                        <p className={ganaLocal ? "font-black" : "text-slate-600"}>{p.puntos_local}</p>
                        <p className={!ganaLocal ? "font-black" : "text-slate-600"}>{p.puntos_visitante}</p>
                      </div>
                      <span className="w-16 shrink-0 text-right text-xs text-slate-400">{fechaCorta(p.fecha)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Accesos */}
      <section>
        <h2 className="mb-3 font-black text-slate-900">Accesos rápidos</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {acciones.map((a) => (
            <Link key={a.href} href={ruta(a.href)} className="rounded-2xl bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
              <p className="text-2xl">{a.icono}</p>
              <p className="mt-1 font-black text-slate-900">{a.titulo}</p>
              <p className="text-xs text-slate-500">{a.detalle}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

function Equipo({ nombre, logo }: { nombre: string; logo?: string | null }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- logos de origen variable
        <img src={logo} alt="" className="h-12 w-12 object-contain" />
      ) : (
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-lg font-black text-slate-500">
          {nombre.slice(0, 1)}
        </span>
      )}
      <p className="w-full truncate text-sm font-black text-slate-900">{nombre}</p>
    </div>
  );
}

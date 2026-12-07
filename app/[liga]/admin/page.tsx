"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  CalendarDays,
  ClipboardList,
  Clock,
  MapPin,
  Palette,
  Shield,
  Users,
  type LucideIcon,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import PrimerosPasos from "@/app/components/admin/PrimerosPasos";
import { useLiga } from "@/app/components/LigaContext";
import { TituloPagina } from "@/app/components/ui";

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

/** "activos" y, si hay inactivos, "de M". */
function textoActivos(activos: number | undefined, total: number | undefined) {
  if (activos === undefined || total === undefined) return undefined;
  return total > activos ? `activos, de ${total}` : "activos";
}

export default function AdminPage() {
  const { liga, ruta, nombre: nombreLiga, temporada, temporadaId, equipo } = useLiga();
  const [totales, setTotales] = useState<{ jugadores: number; equipos: number; jugadoresTotal: number; equiposTotal: number; partidos: number } | null>(null);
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
      const contar = (tabla: "jugadores" | "equipos", soloActivos = false) => {
        const q = supabase.from(tabla).select("id", { count: "exact", head: true }).eq("liga_id", liga.id);
        return soloActivos ? q.eq("activo", true) : q;
      };
      const contarPartidos = () => {
        const q = supabase.from("partidos").select("id", { count: "exact", head: true }).eq("liga_id", liga.id);
        return temporadaId ? q.eq("temporada_id", temporadaId) : q;
      };

      const [j, e, jt, et, p, prox, res] = await Promise.all([
        contar("jugadores", true),
        contar("equipos", true),
        contar("jugadores"),
        contar("equipos"),
        contarPartidos(),
        partidos().neq("estado", "Finalizado").order("fecha", { ascending: true }).order("hora", { ascending: true }).limit(3),
        partidos().eq("estado", "Finalizado").order("fecha", { ascending: false }).limit(5),
      ]);
      if (!vigente) return;
      setTotales({
        jugadores: j.count ?? 0,
        equipos: e.count ?? 0,
        jugadoresTotal: jt.count ?? 0,
        equiposTotal: et.count ?? 0,
        partidos: p.count ?? 0,
      });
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

  const numeros: { texto: string; valor: number | undefined; href: string; icono: LucideIcon; detalle?: string }[] = [
    { texto: "Jugadores", valor: totales?.jugadores, href: "/admin/jugadores", icono: Users, detalle: textoActivos(totales?.jugadores, totales?.jugadoresTotal) },
    { texto: "Equipos", valor: totales?.equipos, href: "/admin/equipos", icono: Shield, detalle: textoActivos(totales?.equipos, totales?.equiposTotal) },
    { texto: "Partidos", valor: totales?.partidos, href: "/admin/partidos", icono: CalendarDays },
  ];

  const acciones: { href: string; icono: LucideIcon; titulo: string; detalle: string }[] = [
    { href: "/planilla", icono: ClipboardList, titulo: "Planilla en vivo", detalle: "Anotar un partido" },
    { href: "/admin/partidos", icono: CalendarDays, titulo: "Partidos", detalle: "Calendario y resultados" },
    { href: "/admin/jugadores", icono: Users, titulo: "Jugadores", detalle: "Plantillas y fotos" },
    { href: "/admin/equipos", icono: Shield, titulo: "Equipos", detalle: "Nombres, logos y colores" },
    { href: "/admin/instagram", icono: Palette, titulo: "Instagram", detalle: "Diseños para redes" },
    { href: "/admin/estadisticas", icono: BarChart3, titulo: "Estadísticas", detalle: "Reportes y PDF" },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <TituloPagina
        subtitulo={`Panel · Temporada ${temporada}`}
        acciones={
          <Link
            href={ruta("/")}
            target="_blank"
            className="inline-flex min-h-11 items-center rounded-lg border border-linea-fuerte bg-superficie px-4 py-2 text-sm font-bold text-tinta hover:bg-fondo"
          >
            Ver página ↗
          </Link>
        }
      >
        {nombreLiga}
      </TituloPagina>

      <PrimerosPasos />

      {/* Números */}
      <section className="grid grid-cols-3 gap-3">
        {numeros.map((n) => (
          <Link key={n.texto} href={ruta(n.href)} className="rounded-xl border border-linea bg-superficie p-3 text-center transition hover:border-linea-fuerte md:p-5">
            <p className="text-2xl font-black text-tinta md:text-4xl">{n.valor ?? "–"}</p>
            <p className="mt-1 flex items-center justify-center gap-1.5 text-sm font-bold text-tenue">
              <n.icono aria-hidden="true" className="h-4 w-4 shrink-0" /> {n.texto}
            </p>
            {n.detalle && <p className="text-xs text-tenue">{n.detalle}</p>}
          </Link>
        ))}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Próximo partido */}
        <section className="rounded-xl border border-linea bg-superficie p-4 md:p-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-bold text-tinta">
              {enCurso && <span aria-hidden="true" className="h-2.5 w-2.5 animate-pulse rounded-full bg-error" />}
              {enCurso ? "Partido en curso" : "Próximo partido"}
            </h2>
            <Link href={ruta("/admin/partidos")} className="text-sm font-bold text-liga underline">
              Calendario →
            </Link>
          </div>

          {siguiente ? (
            <>
              <div className="mt-4 flex items-center justify-between gap-2">
                <Equipo nombre={siguiente.equipo_local} logo={equipo(siguiente.equipo_local)?.logo} />
                <span className="shrink-0 rounded-lg bg-tinta px-2 py-1 text-xs font-black text-white">
                  {enCurso ? `${siguiente.puntos_local ?? 0} - ${siguiente.puntos_visitante ?? 0}` : "VS"}
                </span>
                <Equipo nombre={siguiente.equipo_visitante} logo={equipo(siguiente.equipo_visitante)?.logo} />
              </div>
              <p className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm font-semibold text-tenue">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays aria-hidden="true" className="h-4 w-4" /> {fechaCorta(siguiente.fecha)}
                </span>
                {siguiente.hora && (
                  <span className="inline-flex items-center gap-1.5">
                    <Clock aria-hidden="true" className="h-4 w-4" /> {siguiente.hora}
                  </span>
                )}
                {siguiente.cancha && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin aria-hidden="true" className="h-4 w-4" /> {siguiente.cancha}
                  </span>
                )}
              </p>
              <Link
                href={ruta(`/planilla?partido=${siguiente.id}`)}
                className="mt-4 block rounded-xl bg-liga py-3 text-center font-bold text-liga-texto hover:brightness-110"
              >
                {enCurso ? "Continuar en la planilla" : "Abrir en la planilla"}
              </Link>
              {proximos.length > 1 && (
                <ul className="mt-4 space-y-1 border-t border-linea pt-3 text-sm text-tenue">
                  {proximos.slice(1).map((p) => (
                    <li key={p.id} className="flex justify-between gap-2">
                      <span className="truncate">
                        {p.equipo_local} vs {p.equipo_visitante}
                      </span>
                      <span className="shrink-0 text-tenue">{fechaCorta(p.fecha)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <div className="mt-4 text-center">
              <p className="text-sm text-tenue">No hay partidos programados.</p>
              <Link href={ruta("/admin/partidos")} className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-liga px-4 py-2 text-sm font-bold text-liga-texto">
                Programar partidos
              </Link>
            </div>
          )}
        </section>

        {/* Últimos resultados */}
        <section className="rounded-xl border border-linea bg-superficie p-4 md:p-5">
          <h2 className="font-black text-tinta">Últimos resultados</h2>
          {resultados.length === 0 ? (
            <p className="mt-4 text-sm text-tenue">Todavía no hay partidos finalizados.</p>
          ) : (
            <ul className="mt-3 divide-y divide-linea">
              {resultados.map((p) => {
                const ganaLocal = (p.puntos_local ?? 0) > (p.puntos_visitante ?? 0);
                return (
                  <li key={p.id}>
                    <Link href={ruta(`/resultados/${p.id}`)} className="flex items-center gap-3 py-2.5 hover:bg-fondo">
                      <div className="min-w-0 flex-1 text-sm">
                        <p className={`truncate ${ganaLocal ? "font-black text-tinta" : "text-tenue"}`}>{p.equipo_local}</p>
                        <p className={`truncate ${!ganaLocal ? "font-black text-tinta" : "text-tenue"}`}>{p.equipo_visitante}</p>
                      </div>
                      <div className="text-right text-sm tabular-nums">
                        <p className={ganaLocal ? "font-black" : "text-tenue"}>{p.puntos_local}</p>
                        <p className={!ganaLocal ? "font-black" : "text-tenue"}>{p.puntos_visitante}</p>
                      </div>
                      <span className="w-20 shrink-0 text-right text-xs text-tenue">{fechaCorta(p.fecha)}</span>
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
        <h2 className="mb-3 font-black text-tinta">Accesos rápidos</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {acciones.map((a) => (
            <Link key={a.href} href={ruta(a.href)} className="rounded-xl border border-linea bg-superficie p-4 transition hover:border-linea-fuerte">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-liga-suave text-liga">
                <a.icono aria-hidden="true" className="h-5 w-5" />
              </span>
              <p className="mt-3 font-black text-tinta">{a.titulo}</p>
              <p className="text-sm text-tenue">{a.detalle}</p>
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
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-fondo text-lg font-black text-tenue">
          {nombre.slice(0, 1)}
        </span>
      )}
      <p className="w-full truncate text-sm font-black text-tinta">{nombre}</p>
    </div>
  );
}

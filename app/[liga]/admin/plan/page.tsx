"use client";

import { useCallback, useEffect, useState } from "react";
import { useLiga } from "@/app/components/LigaContext";
import { SoloLectura, useRol } from "@/app/components/admin/RolContext";
import { Aviso, Tarjeta, TituloPagina } from "@/app/components/ui";
import RegistroPago from "@/app/components/admin/RegistroPago";
import HistorialPagos from "@/app/components/admin/HistorialPagos";
import { supabase } from "@/lib/supabase";
import { useModoApp } from "@/lib/modo-app";
import {
  COLOR_ESTADO,
  ETIQUETA_ESTADO,
  formatoFecha,
  formatoPrecio,
  nombreFuncion,
  textoLimite,
  formatoMB,
} from "@/lib/planes";
import type { ConsumoLiga, DatosPago, PagoBD, PlanBD, ResumenPlan } from "@/lib/tipos-db";

const CONSUMOS: { clave: keyof ConsumoLiga; texto: string; max: keyof PlanBD; unidad?: string }[] = [
  { clave: "equipos", texto: "Equipos activos", max: "max_equipos" },
  { clave: "jugadores", texto: "Jugadores activos", max: "max_jugadores" },
  { clave: "administradores", texto: "Administradores", max: "max_administradores" },
  { clave: "anotadores", texto: "Anotadores", max: "max_anotadores" },
  { clave: "almacenamiento_mb", texto: "Almacenamiento", max: "max_almacenamiento_mb", unidad: " MB" },
];

const LIMITES_PLAN: { max: keyof PlanBD; texto: string; singular?: string }[] = [
  { max: "max_equipos", texto: "equipos", singular: "equipo" },
  { max: "max_jugadores", texto: "jugadores", singular: "jugador" },
  { max: "max_administradores", texto: "administradores", singular: "administrador" },
  { max: "max_anotadores", texto: "anotadores", singular: "anotador" },
  { max: "max_almacenamiento_mb", texto: "de almacenamiento" },
];

function Barra({ texto, usado, max, unidad = "" }: { texto: string; usado: number; max: number | null; unidad?: string }) {
  const modoApp = useModoApp();
  const pct = max == null ? 0 : max === 0 ? (usado > 0 ? 100 : 0) : Math.min(100, Math.round((usado / max) * 100));
  const alerta = max != null && pct >= 80;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-bold text-tinta">{texto}</span>
        <span className={alerta ? "font-bold text-error" : "text-tenue"}>
          {usado}{unidad} / {max == null ? "Ilimitado" : unidad === " MB" ? formatoMB(max) : `${max}${unidad}`}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={texto}
        aria-valuenow={usado}
        aria-valuemin={0}
        aria-valuemax={max ?? undefined}
        className="mt-1 h-2.5 overflow-hidden rounded-full bg-linea"
      >
        <div
          className={`h-full rounded-full ${alerta ? "bg-error" : "bg-liga"}`}
          style={{ width: max == null ? "0%" : `${pct}%` }}
        />
      </div>
      {alerta && (
        <p className="mt-1 text-xs font-bold text-error">
          {pct >= 100
            ? modoApp
              ? "Llegaste al límite: no podrás añadir más hasta liberar cupo."
              : "Llegaste al límite: no podrás añadir más hasta liberar cupo o cambiar de plan."
            : "Estás cerca del límite de tu plan."}
        </p>
      )}
    </div>
  );
}

export default function MiPlanPage() {
  const { liga } = useLiga();
  const { esAdministrador } = useRol();
  // En la app (regla 3.1 de Apple) no se muestran precios, datos de pago ni comprobantes.
  const modoApp = useModoApp();
  const [resumen, setResumen] = useState<ResumenPlan | null>(null);
  const [planes, setPlanes] = useState<PlanBD[]>([]);
  const [pago, setPago] = useState<DatosPago | null>(null);
  const [pagos, setPagos] = useState<PagoBD[]>([]);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    if (!esAdministrador) return;
    let vivo = true;
    (async () => {
      const [r, p, d] = await Promise.all([
        supabase.rpc("resumen_plan", { p_liga: liga.id }),
        modoApp ? Promise.resolve({ data: [] }) : supabase.from("planes").select("*").order("orden", { ascending: true }),
        modoApp ? Promise.resolve({ data: null }) : supabase.rpc("datos_pago"),
      ]);
      if (!vivo) return;
      if (r.error || !r.data) setError("No se pudo cargar la información de tu plan.");
      else setResumen(r.data as ResumenPlan);
      setPlanes((p.data ?? []) as PlanBD[]);
      setPago((d.data ?? null) as DatosPago | null);
      setCargando(false);
    })();
    return () => {
      vivo = false;
    };
  }, [esAdministrador, liga.id, modoApp]);

  const cargarPagos = useCallback(async () => {
    const respuesta = await fetch(`/api/pagos?liga=${encodeURIComponent(liga.slug)}`, { cache: "no-store" });
    const datos = await respuesta.json().catch(() => ({}));
    if (respuesta.ok) setPagos((datos.pagos ?? []) as PagoBD[]);
  }, [liga.slug]);

  useEffect(() => {
    if (!esAdministrador || modoApp) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial desde la API
    void cargarPagos();
  }, [esAdministrador, cargarPagos, modoApp]);

  if (!esAdministrador) return <SoloLectura />;

  const cortesia = resumen?.estado === "cortesia";
  const cuentas = pago?.cuentas ?? [];
  const whatsapp = (pago?.whatsapp ?? "").replace(/\D/g, "");

  return (
    <div className="space-y-6">
      <TituloPagina subtitulo={modoApp ? "Plan contratado y consumo." : "Plan contratado, consumo y cómo pagar."}>Mi plan</TituloPagina>

      {error && <Aviso tipo="error">{error}</Aviso>}
      {cargando && !error && <p className="text-tenue">Cargando tu plan…</p>}

      {resumen && (
        <>
          <Tarjeta titulo="Plan actual">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-2xl font-extrabold text-tinta">{resumen.plan.nombre}</p>
              <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${COLOR_ESTADO[resumen.estado]}`}>
                {ETIQUETA_ESTADO[resumen.estado]}
              </span>
            </div>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="font-bold text-tenue">Inicio</dt>
                <dd className="text-tinta">{formatoFecha(resumen.inicio_el)}</dd>
              </div>
              <div>
                <dt className="font-bold text-tenue">Vence</dt>
                <dd className="text-tinta">{cortesia ? "Sin vencimiento" : formatoFecha(resumen.vence_el)}</dd>
              </div>
            </dl>
            {cortesia && (
              <div className="mt-4">
                <Aviso tipo="info">Liga fundadora: plan Liga Pro de cortesía, sin vencimiento.</Aviso>
              </div>
            )}
          </Tarjeta>

          <Tarjeta titulo="Consumo">
            <div className="space-y-4">
              {CONSUMOS.map((c) => (
                <Barra
                  key={c.clave}
                  texto={c.texto}
                  usado={Number(resumen.consumo[c.clave] ?? 0)}
                  max={resumen.plan[c.max] as number | null}
                  unidad={c.unidad}
                />
              ))}
            </div>
            <p className="mt-4 text-sm text-tenue">Los miembros de Consulta no ocupan cupo.</p>
          </Tarjeta>
        </>
      )}

      {!modoApp && planes.length > 0 && (
        <Tarjeta titulo="Planes">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {planes.map((p) => {
              const actual = p.codigo === resumen?.plan.codigo;
              return (
                <article
                  key={p.codigo}
                  className={`rounded-xl border p-4 ${actual ? "border-liga ring-2 ring-liga" : "border-linea"}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-extrabold text-tinta">{p.nombre}</h3>
                    {actual && (
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-liga-suave px-2 py-0.5 text-xs font-extrabold text-tinta">Tu plan</span>
                    )}
                  </div>
                  <p className="mt-2 text-xl font-extrabold text-tinta">
                    {p.precio_mensual_dop > 0 ? `${formatoPrecio(p.precio_mensual_dop)} / mes` : "Gratis"}
                  </p>
                  <p className="text-sm text-tenue">
                    {p.precio_anual_dop != null
                      ? `${formatoPrecio(p.precio_anual_dop)} / año`
                      : p.dias_prueba
                        ? `${p.dias_prueba} días de prueba`
                        : "—"}
                  </p>
                  <ul className="mt-3 space-y-1 text-sm text-tinta">
                    {LIMITES_PLAN.map((l) => (
                      <li key={l.max}>
                        <strong>{l.max === "max_almacenamiento_mb" && p[l.max] != null ? formatoMB(p[l.max] as number) : textoLimite(p[l.max] as number | null)}</strong> {p[l.max] === 1 && l.singular ? l.singular : l.texto}
                      </li>
                    ))}
                  </ul>
                  <ul className="mt-3 space-y-1 border-t border-linea pt-3 text-sm text-tenue">
                    {p.funciones.map((f) => (
                      <li key={f}>{nombreFuncion(f)}</li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        </Tarjeta>
      )}

      {modoApp && (
        <Aviso tipo="info">La gestión del plan no está disponible en la app.</Aviso>
      )}

      {!modoApp && resumen && !cortesia && (
        <Tarjeta titulo="Cómo pagar">
          {cuentas.length === 0 ? (
            <p className="text-tenue">Los datos de pago estarán disponibles pronto.</p>
          ) : (
            <ul className="space-y-3">
              {cuentas.map((c, i) => (
                <li key={i} className="rounded-xl border border-linea p-4 text-sm">
                  <p className="font-extrabold text-tinta">{c.banco}</p>
                  <p className="text-tenue">{c.tipo}</p>
                  <p className="mt-1 text-tinta">Número: <strong>{c.numero}</strong></p>
                  <p className="text-tinta">Titular: {c.titular}</p>
                </li>
              ))}
            </ul>
          )}
          {pago?.instrucciones && <p className="mt-3 whitespace-pre-line text-tinta">{pago.instrucciones}</p>}
          <p className="mt-3 text-sm text-tenue">
            Después de pagar, registra tu comprobante más abajo. Si tienes dudas, escríbenos por WhatsApp.
            {whatsapp && (
              <>
                {" "}
                <a
                  href={`https://wa.me/${whatsapp}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-tinta underline"
                >
                  Escribir por WhatsApp
                </a>
              </>
            )}
          </p>
        </Tarjeta>
      )}

      {!modoApp && resumen && !cortesia && planes.length > 0 && (
        <RegistroPago ligaSlug={liga.slug} planes={planes} onRegistrado={() => void cargarPagos()} />
      )}

      {!modoApp && (pagos.length > 0 || (resumen && !cortesia)) && (
        <HistorialPagos ligaSlug={liga.slug} pagos={pagos} planes={planes} />
      )}
    </div>
  );
}

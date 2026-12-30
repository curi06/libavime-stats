"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Aviso, Boton, Campo } from "@/app/components/ui";
import EnlaceInvitacion from "@/app/components/EnlaceInvitacion";
import { supabase } from "@/lib/supabase";
import { direccionLiga, enlaceLiga } from "@/lib/dominio";
import { COLOR_ESTADO, ETIQUETA_ESTADO, formatoFecha, textoLimite } from "@/lib/planes";
import PagosPlataforma from "@/app/components/plataforma/PagosPlataforma";
import VencimientosSemana from "@/app/components/plataforma/VencimientosSemana";
import AccionesSuscripcion from "@/app/components/plataforma/AccionesSuscripcion";
import type {
  CuentaPago, DatosPago, PagoPlataforma, PlanBD, ResumenLigaPlataforma, SuscripcionPlataforma,
} from "@/lib/tipos-db";

type Solicitud = {
  id: string;
  nombre_liga: string;
  slug_deseado: string | null;
  ciudad: string | null;
  contacto_nombre: string;
  contacto_correo: string;
  contacto_telefono: string | null;
  mensaje: string | null;
  estado: "pendiente" | "aprobada" | "rechazada";
  creada_en: string;
};

type LigaPanel = {
  id: string;
  slug: string;
  nombre: string;
  nombre_corto: string | null;
  ciudad: string | null;
  estado: "activa" | "pendiente" | "suspendida";
  creada_en: string;
};

type Metricas = {
  equipos: number;
  jugadores: number;
  partidos: number;
  finalizados: number;
  miembros: number;
  ultima_actividad: string | null;
};

const PAGO_VACIO: DatosPago = { cuentas: [], instrucciones: "", whatsapp: "" };
const CUENTA_VACIA: CuentaPago = { banco: "", tipo: "", numero: "", titular: "" };

/** "hoy", "hace 3 días", "sin actividad". */
function haceCuanto(fecha: string | null) {
  if (!fecha) return "sin actividad";
  const dias = Math.floor((Date.now() - new Date(fecha).getTime()) / 86_400_000);
  if (dias <= 0) return "hoy";
  if (dias === 1) return "ayer";
  if (dias < 30) return `hace ${dias} días`;
  const meses = Math.floor(dias / 30);
  return meses === 1 ? "hace 1 mes" : `hace ${meses} meses`;
}

const sugerirSlug = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

export default function PlataformaPage() {
  const [solicitudes, setSolicitudes] = useState<Solicitud[]>([]);
  const [ligas, setLigas] = useState<LigaPanel[]>([]);
  const [metricas, setMetricas] = useState<Record<string, Metricas>>({});
  const [planes, setPlanes] = useState<Record<string, ResumenLigaPlataforma>>({});
  const [pago, setPago] = useState<DatosPago>(PAGO_VACIO);
  const [catalogo, setCatalogo] = useState<PlanBD[]>([]);
  const [pagosPendientes, setPagosPendientes] = useState<PagoPlataforma[]>([]);
  const [pagosHistorial, setPagosHistorial] = useState<PagoPlataforma[]>([]);
  const [suscripciones, setSuscripciones] = useState<Record<string, SuscripcionPlataforma>>({});
  const [guardandoPago, setGuardandoPago] = useState(false);
  // Resultado del guardado, junto al botón (los avisos generales salen arriba).
  const [avisoPago, setAvisoPago] = useState<{ tipo: "exito" | "error"; texto: string } | null>(null);
  const [slugs, setSlugs] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [enlace, setEnlace] = useState<{ url: string; nombre: string; liga: string; telefono: string | null } | null>(null);

  const cargar = useCallback(async () => {
    const respuesta = await fetch("/api/plataforma", { cache: "no-store" });
    const datos = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) return setError(datos.error ?? "No se pudo cargar el panel.");
    setSolicitudes(datos.solicitudes);
    setLigas(datos.ligas);
    setMetricas(datos.metricas ?? {});
    setPlanes(datos.planes ?? {});
    const [respuestaPagos, catalogoPlanes] = await Promise.all([
      fetch("/api/plataforma/pagos", { cache: "no-store" }),
      supabase.from("planes").select("*").order("orden", { ascending: true }),
    ]);
    const datosPagos = await respuestaPagos.json().catch(() => ({}));
    if (respuestaPagos.ok) {
      setPagosPendientes(datosPagos.pendientes ?? []);
      setPagosHistorial(datosPagos.historial ?? []);
      setSuscripciones(datosPagos.suscripciones ?? {});
    } else {
      setError(datosPagos.error ?? "No se pudieron cargar los pagos.");
    }
    setCatalogo((catalogoPlanes.data ?? []) as PlanBD[]);
    const { data } = await supabase.from("plataforma_configuracion").select("datos").eq("clave", "datos_pago").maybeSingle();
    const d = (data?.datos ?? {}) as Partial<DatosPago>;
    setPago({ cuentas: d.cuentas ?? [], instrucciones: d.instrucciones ?? "", whatsapp: d.whatsapp ?? "" });
  }, []);

  async function guardarPago() {
    setGuardandoPago(true);
    setAvisoPago(null);
    const { data: guardado, error: fallo } = await supabase
      .from("plataforma_configuracion")
      .upsert({ clave: "datos_pago", datos: pago, actualizado_en: new Date().toISOString() })
      .select("datos")
      .maybeSingle();
    setGuardandoPago(false);
    if (fallo || !guardado) {
      console.error("Error guardando los datos de pago:", fallo);
      return setAvisoPago({
        tipo: "error",
        texto: `No se pudieron guardar los datos de pago${fallo?.message ? `: ${fallo.message}` : "."}`,
      });
    }
    // Mostrar exactamente lo que quedó guardado en la base.
    const d = (guardado.datos ?? {}) as Partial<DatosPago>;
    setPago({ cuentas: d.cuentas ?? [], instrucciones: d.instrucciones ?? "", whatsapp: d.whatsapp ?? "" });
    setAvisoPago({ tipo: "exito", texto: "Datos de pago guardados. Ya los ven las ligas en «Mi plan»." });
  }

  const cambiarCuenta = (i: number, campo: keyof CuentaPago, valor: string) =>
    setPago((p) => ({ ...p, cuentas: p.cuentas.map((c, j) => (j === i ? { ...c, [campo]: valor } : c)) }));

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial desde la API
    void cargar();
  }, [cargar]);

  async function accion(cuerpo: object, exito: string, solicitud?: Solicitud) {
    setOcupado(true);
    setEnlace(null);
    setError("");
    setMensaje("");
    const respuesta = await fetch("/api/plataforma", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
    });
    const datos = await respuesta.json().catch(() => ({}));
    setOcupado(false);
    if (!respuesta.ok) return setError(datos.error ?? "La operación no se pudo completar.");
    setMensaje(datos.aviso ? `${exito} ⚠️ ${datos.aviso}` : exito);
    if (datos.enlace && solicitud) {
      setEnlace({
        url: datos.enlace,
        nombre: solicitud.contacto_nombre,
        liga: solicitud.nombre_liga,
        telefono: solicitud.contacto_telefono,
      });
    }
    void cargar();
  }

  /** Acciones de pagos y suscripciones; devuelve true si salió bien. */
  async function accionPagos(cuerpo: Record<string, unknown>, exito: string) {
    setOcupado(true);
    setError("");
    setMensaje("");
    const respuesta = await fetch("/api/plataforma/pagos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
    });
    const datos = await respuesta.json().catch(() => ({}));
    setOcupado(false);
    if (!respuesta.ok) {
      setError(datos.error ?? "La operación no se pudo completar.");
      return false;
    }
    setMensaje(exito);
    void cargar();
    return true;
  }

  async function verComprobante(pagoId: string) {
    setError("");
    const ventana = window.open("", "_blank");
    const respuesta = await fetch(`/api/plataforma/pagos?comprobante=${pagoId}`, { cache: "no-store" });
    const datos = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok || !datos.url) {
      ventana?.close();
      return setError(datos.error ?? "No se pudo abrir el comprobante.");
    }
    if (ventana) ventana.location.href = datos.url;
    else window.location.assign(datos.url);
  }

  const pendientes = solicitudes.filter((s) => s.estado === "pendiente");
  const suma = (campo: keyof Omit<Metricas, "ultima_actividad">) =>
    Object.values(metricas).reduce((total, m) => total + m[campo], 0);
  const resumen = [
    { valor: ligas.filter((l) => l.estado === "activa").length, texto: "ligas activas" },
    { valor: pendientes.length, texto: "solicitudes pendientes" },
    { valor: suma("equipos"), texto: "equipos" },
    { valor: suma("jugadores"), texto: "jugadores" },
    { valor: suma("finalizados"), texto: "partidos jugados" },
  ];
  const revisadas = solicitudes.filter((s) => s.estado !== "pendiente");

  return (
    <main className="min-h-screen bg-fondo px-4 py-10">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <h1 className="text-2xl md:text-3xl font-extrabold text-tinta">5Pro Sport · Plataforma</h1>
          <Link href="/cuenta?ver=1" className="inline-flex min-h-11 items-center font-bold text-orange-700 hover:underline">
            Mi cuenta y mis ligas
          </Link>
        </div>
        <p className="mt-1 text-tenue">Solicitudes de ligas nuevas y estado de las ligas.</p>

        <VencimientosSemana pagosPendientes={pagosPendientes.length} />

        <section className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-5">
          {resumen.map((r) => (
            <div key={r.texto} className="rounded-2xl border border-linea bg-superficie p-4 text-center">
              <p className="text-3xl font-extrabold text-tinta">{r.valor}</p>
              <p className="text-xs font-bold uppercase tracking-wide text-tenue">{r.texto}</p>
            </div>
          ))}
        </section>

        {error && <div className="mt-4"><Aviso tipo="error">{error}</Aviso></div>}
        {mensaje && <div className="mt-4"><Aviso tipo="exito">{mensaje}</Aviso></div>}
        {enlace && <EnlaceInvitacion enlace={enlace.url} nombre={enlace.nombre} liga={enlace.liga} telefono={enlace.telefono} />}

        <section className="mt-8">
          <h2 className="text-xl font-extrabold text-tinta">Solicitudes pendientes ({pendientes.length})</h2>
          {pendientes.length === 0 && <p className="mt-3 text-tenue">No hay solicitudes pendientes.</p>}
          <div className="mt-3 space-y-4">
            {pendientes.map((s) => {
              const slug = slugs[s.id] ?? s.slug_deseado ?? sugerirSlug(s.nombre_liga);
              return (
                <article key={s.id} className="rounded-2xl border border-linea bg-superficie p-6">
                  <div className="flex flex-col justify-between gap-2 md:flex-row">
                    <div>
                      <p className="text-xl font-extrabold text-tinta">{s.nombre_liga}</p>
                      <p className="text-sm text-tenue">
                        {s.ciudad ?? "Sin ciudad"} · {new Date(s.creada_en).toLocaleDateString("es-DO")}
                      </p>
                    </div>
                    <div className="text-sm text-tinta md:text-right">
                      <p className="font-bold">{s.contacto_nombre}</p>
                      <p>{s.contacto_correo}</p>
                      {s.contacto_telefono && <p>{s.contacto_telefono}</p>}
                    </div>
                  </div>
                  {s.mensaje && <p className="mt-3 rounded-xl bg-fondo p-3 text-tinta">{s.mensaje}</p>}
                  <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-end">
                    <div className="flex-1">
                      <Campo
                        etiqueta="Dirección de la liga"
                        ayuda={`Quedará en ${direccionLiga(slug)}`}
                        value={slug}
                        onChange={(e) => setSlugs((a) => ({ ...a, [s.id]: sugerirSlug(e.target.value) }))}
                      />
                    </div>
                    <Boton
                      disabled={ocupado}
                      onClick={() => void accion({ accion: "aprobar", solicitud_id: s.id, slug }, `✅ ${s.nombre_liga} creada en ${direccionLiga(slug)}.`, s)}
                      className="bg-exito! text-white!"
                    >
                      Aprobar y crear liga
                    </Boton>
                    <Boton
                      variante="secundario"
                      disabled={ocupado}
                      onClick={() => window.confirm(`¿Rechazar la solicitud de ${s.nombre_liga}?`) && void accion({ accion: "rechazar", solicitud_id: s.id }, "Solicitud rechazada.")}
                      className="text-error!"
                    >
                      Rechazar
                    </Boton>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className="mt-10">
          <h2 className="text-xl font-extrabold text-tinta">Ligas ({ligas.length})</h2>
          <div className="mt-3 overflow-hidden rounded-2xl border border-linea bg-superficie">
            <ul className="divide-y divide-linea">
              {ligas.map((l) => (
                <li key={l.id} className="flex flex-col gap-3 p-5 md:flex-row md:flex-wrap md:items-center md:justify-between">
                  <div>
                    <Link href={enlaceLiga(l.slug)} className="inline-flex min-h-11 items-center font-extrabold text-tinta hover:underline">
                      {l.nombre_corto ?? l.nombre}
                    </Link>
                    <p className="text-sm text-tenue">{direccionLiga(l.slug)} · {l.ciudad ?? "—"}</p>
                    {planes[l.id] && (
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-tenue">
                        <span className="font-bold text-tinta">{planes[l.id].plan_nombre ?? "Sin plan"}</span>
                        <span className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${COLOR_ESTADO[planes[l.id].estado_suscripcion]}`}>
                          {ETIQUETA_ESTADO[planes[l.id].estado_suscripcion]}
                        </span>
                        <span>
                          {planes[l.id].estado_suscripcion === "cortesia"
                            ? "sin vencimiento"
                            : `vence el ${formatoFecha(planes[l.id].vence_el)}`}
                        </span>
                        <span>
                          · equipos {planes[l.id].consumo.equipos}/{textoLimite(planes[l.id].limites.equipos)} · jugadores{" "}
                          {planes[l.id].consumo.jugadores}/{textoLimite(planes[l.id].limites.jugadores)}
                        </span>
                      </p>
                    )}
                    {metricas[l.id] && (
                      <p className="mt-1 text-sm text-tenue">
                        {metricas[l.id].equipos} equipos · {metricas[l.id].jugadores} jugadores ·{" "}
                        {metricas[l.id].finalizados}/{metricas[l.id].partidos} partidos jugados ·{" "}
                        {metricas[l.id].miembros} miembros ·{" "}
                        <span className={metricas[l.id].ultima_actividad ? "" : "font-bold text-amber-700"}>
                          {haceCuanto(metricas[l.id].ultima_actividad)}
                        </span>
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                        l.estado === "activa" ? "bg-green-100 text-green-800" : l.estado === "suspendida" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {l.estado}
                    </span>
                    {l.estado === "activa" ? (
                      <Boton
                        variante="secundario"
                        disabled={ocupado}
                        onClick={() => window.confirm(`¿Suspender ${l.nombre}? Su página dejará de ser pública.`) && void accion({ accion: "estado", liga_id: l.id, estado: "suspendida" }, `${l.nombre} suspendida.`)}
                      >
                        Suspender
                      </Boton>
                    ) : (
                      <Boton
                        disabled={ocupado}
                        onClick={() => void accion({ accion: "estado", liga_id: l.id, estado: "activa" }, `${l.nombre} activada.`)}
                        className="bg-exito! text-white!"
                      >
                        Activar
                      </Boton>
                    )}
                  </div>
                  <AccionesSuscripcion
                    ligaId={l.id}
                    nombre={l.nombre_corto ?? l.nombre}
                    suscripcion={suscripciones[l.id]}
                    planes={catalogo}
                    ocupado={ocupado}
                    enviar={accionPagos}
                  />
                </li>
              ))}
            </ul>
          </div>
        </section>

        <PagosPlataforma
          pendientes={pagosPendientes}
          historial={pagosHistorial}
          planes={catalogo}
          ligas={ligas.map((l) => ({ id: l.id, nombre: l.nombre_corto ?? l.nombre }))}
          ocupado={ocupado}
          enviar={accionPagos}
          verComprobante={(id) => void verComprobante(id)}
        />

        <section className="mt-10">
          <h2 className="text-xl font-extrabold text-tinta">Datos de pago</h2>
          <p className="mt-1 text-sm text-tenue">Los ven los administradores de las ligas en «Mi plan».</p>
          <div className="mt-3 space-y-4 rounded-2xl border border-linea bg-superficie p-6">
            {pago.cuentas.map((c, i) => (
              <div key={i} className="grid gap-3 rounded-xl border border-linea p-4 md:grid-cols-2">
                <Campo etiqueta="Banco" value={c.banco} onChange={(e) => cambiarCuenta(i, "banco", e.target.value)} maxLength={80} />
                <Campo etiqueta="Tipo de cuenta" value={c.tipo} onChange={(e) => cambiarCuenta(i, "tipo", e.target.value)} maxLength={40} />
                <Campo etiqueta="Número" value={c.numero} onChange={(e) => cambiarCuenta(i, "numero", e.target.value)} maxLength={40} />
                <Campo etiqueta="Titular" value={c.titular} onChange={(e) => cambiarCuenta(i, "titular", e.target.value)} maxLength={120} />
                <div className="md:col-span-2">
                  <Boton
                    variante="secundario"
                    onClick={() => setPago((p) => ({ ...p, cuentas: p.cuentas.filter((_, j) => j !== i) }))}
                  >
                    Quitar cuenta
                  </Boton>
                </div>
              </div>
            ))}
            <Boton variante="secundario" onClick={() => setPago((p) => ({ ...p, cuentas: [...p.cuentas, { ...CUENTA_VACIA }] }))}>
              Añadir cuenta
            </Boton>
            <Campo
              como="textarea"
              etiqueta="Instrucciones"
              rows={3}
              value={pago.instrucciones}
              onChange={(e) => setPago((p) => ({ ...p, instrucciones: e.target.value }))}
              maxLength={1000}
            />
            <Campo
              etiqueta="WhatsApp"
              ayuda="Con código de país, solo números."
              value={pago.whatsapp}
              onChange={(e) => setPago((p) => ({ ...p, whatsapp: e.target.value }))}
              maxLength={30}
            />
            <Boton cargando={guardandoPago} textoCargando="Guardando…" onClick={() => void guardarPago()}>
              Guardar datos de pago
            </Boton>
            {avisoPago && (
              <div role="status">
                <Aviso tipo={avisoPago.tipo}>{avisoPago.texto}</Aviso>
              </div>
            )}
          </div>
        </section>

        {revisadas.length > 0 && (
          <section className="mt-10">
            <h2 className="text-xl font-extrabold text-tinta">Solicitudes revisadas</h2>
            <ul className="mt-3 space-y-2 text-sm text-tenue">
              {revisadas.map((s) => (
                <li key={s.id}>
                  <span aria-hidden="true">{s.estado === "aprobada" ? "✅" : "❌"}</span>{s.estado === "aprobada" ? " Aprobada:" : " Rechazada:"} {s.nombre_liga} · {s.contacto_correo}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}

import { NextResponse } from "next/server";
import { verificarAdminPlataforma } from "@/lib/plataforma-auth";
import { supabaseServicio } from "@/lib/liga-api";
import { crearSupabaseServidor } from "@/lib/supabase-server";
import { traducirErrorPago } from "@/lib/planes";

export const runtime = "nodejs";

const BUCKET = "comprobantes";
const UUID = /^[0-9a-f-]{36}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const PLANES = ["basico", "liga", "liga_pro"];
const PLANES_AJUSTE = ["free_trial", ...PLANES];
const CICLOS = ["mensual", "anual"];
const METODOS = ["transferencia", "deposito", "efectivo", "paypal", "otro"];

const error = (mensaje: string, status = 400) => NextResponse.json({ error: mensaje }, { status });

type Cuerpo = Record<string, unknown>;
const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const numero = (v: unknown) => (v === "" || v == null ? NaN : Number(v));
const fecha = (v: unknown) => (typeof v === "string" && FECHA.test(v) ? v : null);

/** Pagos pendientes (primero) y últimos 50 del historial; o enlace firmado a un comprobante. */
export async function GET(request: Request) {
  const acceso = await verificarAdminPlataforma();
  if (acceso.respuesta) return acceso.respuesta;

  const servicio = supabaseServicio();
  const pagoId = new URL(request.url).searchParams.get("comprobante");

  if (pagoId) {
    if (!UUID.test(pagoId)) return error("Pago no válido.");
    const { data: pago } = await servicio.from("pagos").select("comprobante_ruta").eq("id", pagoId).maybeSingle();
    if (!pago?.comprobante_ruta) return error("No hay comprobante para ese pago.", 404);
    const { data, error: fallo } = await servicio.storage.from(BUCKET).createSignedUrl(pago.comprobante_ruta, 60);
    if (fallo || !data) return error("No se pudo abrir el comprobante.", 500);
    return NextResponse.json({ url: data.signedUrl });
  }

  const [pendientes, historial] = await Promise.all([
    servicio.from("pagos").select("*").eq("estado", "pendiente").order("registrado_en", { ascending: true }),
    servicio.from("pagos").select("*").neq("estado", "pendiente").order("registrado_en", { ascending: false }).limit(50),
  ]);
  if (pendientes.error || historial.error) {
    console.error("Error listando pagos:", pendientes.error ?? historial.error);
    return error("No se pudieron cargar los pagos.", 500);
  }

  const pagos = [...(pendientes.data ?? []), ...(historial.data ?? [])];
  const ids = [...new Set(pagos.map((p) => p.liga_id as string))];
  const [ligas, suscripciones] = ids.length
    ? await Promise.all([
        servicio.from("ligas").select("id, nombre, nombre_corto, slug").in("id", ids),
        servicio.from("suscripciones").select("liga_id, plan_codigo, ciclo, vence_el").in("liga_id", ids),
      ])
    : [{ data: [] }, { data: [] }];
  const porLiga = new Map((ligas.data ?? []).map((l) => [l.id as string, l]));
  const porSus = new Map((suscripciones.data ?? []).map((s) => [s.liga_id as string, s]));

  const enriquecer = (p: (typeof pagos)[number]) => {
    const l = porLiga.get(p.liga_id);
    const s = porSus.get(p.liga_id);
    return {
      ...p,
      liga_nombre: l?.nombre_corto ?? l?.nombre ?? "—",
      liga_slug: l?.slug ?? "",
      suscripcion_plan: s?.plan_codigo ?? null,
      suscripcion_ciclo: s?.ciclo ?? null,
      suscripcion_vence_el: s?.vence_el ?? null,
    };
  };

  // Suscripción de cada liga (para ajustar y cancelar desde la lista de ligas).
  const todas = await servicio.from("suscripciones").select("liga_id, plan_codigo, ciclo, inicio_el, vence_el, cancelada_en");
  const suscripcionesPorLiga = Object.fromEntries((todas.data ?? []).map((s) => [s.liga_id as string, s]));

  return NextResponse.json({
    pendientes: (pendientes.data ?? []).map(enriquecer),
    historial: (historial.data ?? []).map(enriquecer),
    suscripciones: suscripcionesPorLiga,
  });
}

/** Confirmar, rechazar, anular, registrar pago directo, ajustar o cancelar suscripciones. */
export async function POST(request: Request) {
  const acceso = await verificarAdminPlataforma();
  if (acceso.respuesta) return acceso.respuesta;

  const c = (await request.json().catch(() => null)) as Cuerpo | null;
  if (!c || typeof c !== "object") return error("Solicitud no válida.");

  // Con la sesión de la plataforma (no la llave de servicio): las RPC auditan a auth.uid().
  const supabase = await crearSupabaseServidor();
  const accion = texto(c.accion);
  let resultado;

  switch (accion) {
    case "confirmar": {
      const pago = texto(c.pago_id);
      const monto = numero(c.monto_final);
      const validada = fecha(c.fecha_pago_validada);
      if (!UUID.test(pago)) return error("Pago no válido.");
      if (!Number.isFinite(monto) || monto < 0) return error("El monto final no es válido.");
      if (!validada) return error("La fecha de pago no es válida.");
      resultado = await supabase.rpc("confirmar_pago", {
        p_pago: pago,
        p_monto_final: monto,
        p_fecha_pago_validada: validada,
        p_notas: texto(c.notas) || null,
      });
      break;
    }
    case "rechazar":
    case "anular": {
      const pago = texto(c.pago_id);
      const motivo = texto(c.motivo);
      if (!UUID.test(pago)) return error("Pago no válido.");
      if (!motivo) return error("Escribe el motivo.");
      resultado = await supabase.rpc(accion === "rechazar" ? "rechazar_pago" : "anular_pago", {
        p_pago: pago,
        p_motivo: motivo,
      });
      break;
    }
    case "directo": {
      const liga = texto(c.liga_id);
      const monto = numero(c.monto);
      const pagado = fecha(c.fecha_pago);
      if (!UUID.test(liga)) return error("Elige la liga.");
      if (!PLANES.includes(texto(c.plan_codigo))) return error("Elige un plan válido.");
      if (!CICLOS.includes(texto(c.ciclo))) return error("Elige un ciclo válido.");
      if (!METODOS.includes(texto(c.metodo))) return error("Elige un método válido.");
      if (!Number.isFinite(monto) || monto <= 0) return error("El monto debe ser mayor que cero.");
      if (!pagado) return error("La fecha de pago no es válida.");
      resultado = await supabase.rpc("registrar_pago_directo", {
        p_liga: liga,
        p_plan: texto(c.plan_codigo),
        p_ciclo: texto(c.ciclo),
        p_monto: monto,
        p_metodo: texto(c.metodo),
        p_referencia: texto(c.referencia) || null,
        p_fecha_pago: pagado,
        p_notas: texto(c.notas) || null,
      });
      break;
    }
    case "ajustar": {
      const liga = texto(c.liga_id);
      const ciclo = texto(c.ciclo);
      const inicio = fecha(c.inicio);
      const vence = c.vence ? fecha(c.vence) : null;
      const motivo = texto(c.motivo);
      if (!UUID.test(liga)) return error("Liga no válida.");
      if (!PLANES_AJUSTE.includes(texto(c.plan_codigo))) return error("Elige un plan válido.");
      if (!["prueba", "mensual", "anual", "cortesia"].includes(ciclo)) return error("Elige un ciclo válido.");
      if (!inicio) return error("La fecha de inicio no es válida.");
      if (c.vence && !vence) return error("La fecha de vencimiento no es válida.");
      if (ciclo !== "cortesia" && !vence) return error("Indica la fecha de vencimiento.");
      if (!motivo) return error("Escribe el motivo.");
      resultado = await supabase.rpc("ajustar_suscripcion", {
        p_liga: liga,
        p_plan: texto(c.plan_codigo),
        p_ciclo: ciclo,
        p_inicio: inicio,
        p_vence: ciclo === "cortesia" ? null : vence,
        p_motivo: motivo,
      });
      break;
    }
    case "cancelar": {
      const liga = texto(c.liga_id);
      const motivo = texto(c.motivo);
      if (!UUID.test(liga)) return error("Liga no válida.");
      if (typeof c.cancelar !== "boolean") return error("Solicitud no válida.");
      if (!motivo) return error("Escribe el motivo.");
      resultado = await supabase.rpc("cancelar_suscripcion", { p_liga: liga, p_cancelar: c.cancelar, p_motivo: motivo });
      break;
    }
    default:
      return error("Acción no reconocida.");
  }

  if (resultado.error) {
    return error(traducirErrorPago(resultado.error));
  }
  return NextResponse.json({ ok: true, resultado: resultado.data });
}

import { NextResponse } from "next/server";
import { verificarAdminPlataforma } from "@/lib/plataforma-auth";
import { crearSupabaseServidor } from "@/lib/supabase-server";
import { traducirErrorPago } from "@/lib/planes";

export const runtime = "nodejs";

const UUID = /^[0-9a-f-]{36}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

const error = (mensaje: string, status = 400) => NextResponse.json({ error: mensaje }, { status });

/** Ligas que vencen en los próximos 7 días o vencieron hace 15 días o menos. */
export async function GET() {
  const acceso = await verificarAdminPlataforma();
  if (acceso.respuesta) return acceso.respuesta;

  const supabase = await crearSupabaseServidor();
  const { data, error: fallo } = await supabase.rpc("vencimientos_semana");
  if (fallo) return error(traducirErrorPago(fallo) || "No se pudieron cargar los vencimientos.", 500);
  // Días de gracia configurados por EMMI (por defecto 7), para el texto de WhatsApp.
  const { data: config } = await supabase
    .from("plataforma_configuracion")
    .select("datos")
    .eq("clave", "dias_gracia")
    .maybeSingle();
  const diasGracia = Number(config?.datos);
  return NextResponse.json({ vencimientos: data ?? [], dias_gracia: Number.isInteger(diasGracia) && diasGracia >= 0 ? diasGracia : 7 });
}

/** Marca el aviso de WhatsApp como enviado. Cuerpo: { liga_id, clave } (clave = vence_el). */
export async function POST(request: Request) {
  const acceso = await verificarAdminPlataforma();
  if (acceso.respuesta) return acceso.respuesta;

  const cuerpo = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const ligaId = typeof cuerpo.liga_id === "string" ? cuerpo.liga_id : "";
  const clave = typeof cuerpo.clave === "string" ? cuerpo.clave : "";
  if (!UUID.test(ligaId)) return error("Liga no válida.");
  if (!FECHA.test(clave)) return error("Clave no válida.");

  const supabase = await crearSupabaseServidor();
  const { error: fallo } = await supabase.rpc("marcar_whatsapp_enviado", { p_liga: ligaId, p_clave: clave });
  if (fallo) return error(traducirErrorPago(fallo) || "No se pudo marcar el aviso.", 500);
  return NextResponse.json({ ok: true });
}

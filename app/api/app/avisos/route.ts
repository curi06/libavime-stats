import { after, NextResponse } from "next/server";
import { resolverLiga, supabaseServicio } from "@/lib/liga-api";
import { verificarAdministrador } from "@/lib/admin-auth";
import { crearSupabaseServidor } from "@/lib/supabase-server";
import { procesarCola } from "@/lib/avisos-app";

export const runtime = "nodejs";

const error = (mensaje: string, status: number) => NextResponse.json({ error: mensaje }, { status });

/** Historial de avisos de la liga y cuántas personas la siguen en la app. */
export async function GET(request: Request) {
  const resuelta = await resolverLiga(new URL(request.url).searchParams.get("liga"));
  if (resuelta.respuesta) return resuelta.respuesta;
  const liga = resuelta.liga;

  const acceso = await verificarAdministrador("ver los avisos", liga);
  if (acceso.respuesta) return acceso.respuesta;

  const db = supabaseServicio();
  const [historial, seguidores] = await Promise.all([
    db
      .from("avisos_app")
      .select("id, tipo, titulo, cuerpo, estado, destinatarios, enviados, creado_en, enviado_en")
      .eq("liga_id", liga.id)
      .order("creado_en", { ascending: false })
      .limit(30),
    db
      .from("dispositivos_app")
      .select("id", { count: "exact", head: true })
      .eq("activo", true)
      .contains("ligas", [liga.id]),
  ]);
  if (historial.error || seguidores.error) {
    console.error("Error leyendo avisos:", historial.error?.message ?? seguidores.error?.message);
    return error("No se pudieron cargar los avisos.", 500);
  }
  return NextResponse.json({ avisos: historial.data ?? [], seguidores: seguidores.count ?? 0 });
}

/** Crea un aviso manual y lo envía enseguida. */
export async function POST(request: Request) {
  let datos: { liga?: unknown; titulo?: unknown; cuerpo?: unknown };
  try {
    datos = await request.json();
  } catch {
    return error("Solicitud no válida.", 400);
  }
  const titulo = typeof datos.titulo === "string" ? datos.titulo.trim() : "";
  const cuerpo = typeof datos.cuerpo === "string" ? datos.cuerpo.trim() : "";

  const resuelta = await resolverLiga(typeof datos.liga === "string" ? datos.liga : null);
  if (resuelta.respuesta) return resuelta.respuesta;
  const liga = resuelta.liga;

  const acceso = await verificarAdministrador("enviar avisos", liga, true);
  if (acceso.respuesta) return acceso.respuesta;

  if (titulo.length < 1 || titulo.length > 80) return error("El título debe tener entre 1 y 80 caracteres.", 400);
  if (cuerpo.length < 1 || cuerpo.length > 240) return error("El mensaje debe tener entre 1 y 240 caracteres.", 400);

  // Cliente de sesión: la función de la base de datos vuelve a comprobar los permisos.
  const supabase = await crearSupabaseServidor();
  const { error: fallo } = await supabase.rpc("enviar_aviso_manual", {
    p_liga: liga.id,
    p_titulo: titulo,
    p_cuerpo: cuerpo,
  });
  if (fallo) {
    const m = fallo.message ?? "";
    if (m.includes("AVISO_LIMITE")) return error("Ya enviaste 3 avisos hoy. Mañana podrás enviar más.", 429);
    if (m.includes("AVISO_TEXTO")) return error("Revisa el título (hasta 80) y el mensaje (hasta 240).", 400);
    if (m.includes("SOLO_LECTURA")) return error("La liga está en solo lectura y no puede enviar avisos ahora.", 409);
    if (m.includes("SOLO_ADMINISTRADORES")) return error("Solo los administradores pueden enviar avisos.", 403);
    console.error("Error creando aviso:", m);
    return error("No se pudo crear el aviso.", 500);
  }

  after(async () => {
    try {
      await procesarCola();
    } catch (e) {
      console.error("Error procesando avisos:", e instanceof Error ? e.message : "");
    }
  });
  return NextResponse.json({ ok: true });
}

import { NextResponse } from "next/server";
import { supabaseServicio } from "@/lib/liga-api";

export const runtime = "nodejs";

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const error = (mensaje: string, status: number) => NextResponse.json({ error: mensaje }, { status });

async function cuerpo(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const datos = await request.json();
    return datos && typeof datos === "object" && !Array.isArray(datos) ? (datos as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// Tokens de Firebase/APNs: letras, números y _ : - . (nada de espacios ni símbolos).
const tokenValido = (t: unknown): t is string =>
  typeof t === "string" && t.length >= 20 && t.length <= 4096 && /^[A-Za-z0-9_:.-]+$/.test(t);

// Tope global de teléfonos NUEVOS por hora (los ya registrados siempre pueden
// actualizarse). Evita que un abuso llene la tabla; un límite en memoria no
// sirve en Vercel porque cada instancia tiene el suyo.
const MAX_NUEVOS_POR_HORA = 500;

/** Registra o actualiza un teléfono y las ligas que sigue (sin sesión). */
export async function POST(request: Request) {
  const datos = await cuerpo(request);
  if (!datos) return error("Solicitud no válida.", 400);
  const { token, plataforma, ligas } = datos;

  if (!tokenValido(token)) return error("Dispositivo no válido.", 400);
  if (plataforma !== "ios" && plataforma !== "android") return error("Plataforma no válida.", 400);
  if (
    !Array.isArray(ligas) ||
    ligas.length > 20 ||
    !ligas.every((s) => typeof s === "string" && s.length <= 60 && SLUG.test(s))
  ) {
    return error("La lista de ligas no es válida (máximo 20).", 400);
  }

  const db = supabaseServicio();
  const slugs = [...new Set(ligas as string[])];
  let ids: string[] = [];
  if (slugs.length > 0) {
    const { data, error: fallo } = await db.from("ligas").select("id").in("slug", slugs).eq("estado", "activa");
    if (fallo) {
      console.error("Error buscando ligas del dispositivo:", fallo.message);
      return error("No se pudo guardar. Intenta de nuevo.", 500);
    }
    ids = (data ?? []).map((l) => l.id as string);
  }

  const existente = await db.from("dispositivos_app").select("id").eq("token", token).maybeSingle();
  if (existente.error) {
    console.error("Error buscando dispositivo:", existente.error.message);
    return error("No se pudo guardar. Intenta de nuevo.", 500);
  }
  if (!existente.data) {
    const haceUnaHora = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count, error: falloConteo } = await db
      .from("dispositivos_app")
      .select("id", { count: "exact", head: true })
      .gte("creado_en", haceUnaHora);
    if (falloConteo) {
      console.error("Error contando dispositivos nuevos:", falloConteo.message);
      return error("No se pudo guardar. Intenta de nuevo.", 500);
    }
    if ((count ?? 0) >= MAX_NUEVOS_POR_HORA) return error("Demasiados registros. Intenta más tarde.", 429);
  }

  const { error: fallo } = await db.from("dispositivos_app").upsert(
    {
      token,
      plataforma,
      ligas: ids,
      activo: true,
      ultimo_error: null,
      actualizado_en: new Date().toISOString(),
    },
    { onConflict: "token" }
  );
  if (fallo) {
    console.error("Error guardando dispositivo:", fallo.message);
    return error("No se pudo guardar. Intenta de nuevo.", 500);
  }
  return NextResponse.json({ ok: true });
}

/** Desactiva un teléfono (dejó de querer avisos). */
export async function DELETE(request: Request) {
  const datos = await cuerpo(request);
  if (!datos || !tokenValido(datos.token)) return error("Dispositivo no válido.", 400);
  const { error: fallo } = await supabaseServicio()
    .from("dispositivos_app")
    .update({ activo: false, actualizado_en: new Date().toISOString() })
    .eq("token", datos.token);
  if (fallo) {
    console.error("Error desactivando dispositivo:", fallo.message);
    return error("No se pudo guardar. Intenta de nuevo.", 500);
  }
  return NextResponse.json({ ok: true });
}

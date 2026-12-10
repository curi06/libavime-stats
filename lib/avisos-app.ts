import { supabaseServicio } from "@/lib/liga-api";
import { enviarATokens, pushConfigurado } from "@/lib/push";
import { urlLiga } from "@/lib/dominio";

/** Cola de avisos de la app (solo servidor). */

const MAX_INTENTOS = 3;
const LOTE_TOKENS = 500;

export type ResumenCola = {
  procesados: number;
  enviados: number;
  sin_destinatarios: number;
  fallidos: number;
  reintentos: number;
  configurado: boolean;
};

type Aviso = {
  id: number;
  liga_id: string;
  titulo: string;
  cuerpo: string;
  ruta: string | null;
  intentos: number;
};

export async function procesarCola(limite = 20): Promise<ResumenCola> {
  const db = supabaseServicio();
  const resumen: ResumenCola = {
    procesados: 0,
    enviados: 0,
    sin_destinatarios: 0,
    fallidos: 0,
    reintentos: 0,
    configurado: pushConfigurado(),
  };

  const { data: pendientes, error } = await db
    .from("avisos_app")
    .select("id")
    .eq("estado", "pendiente")
    .order("creado_en", { ascending: true })
    .limit(limite);
  if (error) {
    console.error("Error leyendo la cola de avisos:", error.message);
    return resumen;
  }

  for (const { id } of pendientes ?? []) {
    // Reserva atómica: solo un proceso logra pasar el aviso de pendiente a enviando.
    const { data: tomado } = await db
      .from("avisos_app")
      .update({ estado: "enviando" })
      .eq("id", id)
      .eq("estado", "pendiente")
      .select("id, liga_id, titulo, cuerpo, ruta, intentos")
      .maybeSingle<Aviso>();
    if (!tomado) continue;
    resumen.procesados++;
    try {
      await enviarAviso(db, tomado, resumen);
    } catch (e) {
      console.error("Error enviando aviso", tomado.id, e instanceof Error ? e.message : "");
      const intentos = tomado.intentos + 1;
      const agotado = intentos >= MAX_INTENTOS;
      await db
        .from("avisos_app")
        .update({ estado: agotado ? "fallido" : "pendiente", intentos })
        .eq("id", tomado.id);
      if (agotado) resumen.fallidos++;
      else resumen.reintentos++;
    }
  }
  return resumen;
}

async function enviarAviso(db: ReturnType<typeof supabaseServicio>, aviso: Aviso, resumen: ResumenCola) {
  const { data: dispositivos, error } = await db
    .from("dispositivos_app")
    .select("token")
    .eq("activo", true)
    .contains("ligas", [aviso.liga_id])
    .limit(LOTE_TOKENS * 20);
  if (error) throw new Error("No se pudieron leer los dispositivos.");

  const tokens = (dispositivos ?? []).map((d) => d.token as string);
  if (tokens.length === 0) {
    await db
      .from("avisos_app")
      .update({ estado: "sin_destinatarios", destinatarios: 0, enviados: 0, enviado_en: new Date().toISOString() })
      .eq("id", aviso.id);
    resumen.sin_destinatarios++;
    return;
  }

  // Sin credenciales de Firebase no se marca nada como enviado: vuelve a la cola sin gastar intento.
  if (!pushConfigurado()) {
    await db.from("avisos_app").update({ estado: "pendiente" }).eq("id", aviso.id);
    resumen.reintentos++;
    return;
  }

  const { data: liga } = await db.from("ligas").select("slug").eq("id", aviso.liga_id).maybeSingle();
  if (!liga?.slug) throw new Error("La liga del aviso no existe.");
  const url = urlLiga(liga.slug, aviso.ruta ?? "/");

  let enviados = 0;
  const invalidos: string[] = [];
  for (let i = 0; i < tokens.length; i += LOTE_TOKENS) {
    const r = await enviarATokens(tokens.slice(i, i + LOTE_TOKENS), { titulo: aviso.titulo, cuerpo: aviso.cuerpo, url });
    enviados += r.enviados;
    invalidos.push(...r.invalidos);
  }

  if (invalidos.length > 0) {
    await db
      .from("dispositivos_app")
      .update({ activo: false, ultimo_error: "Token no válido (desinstalada o caducado)", actualizado_en: new Date().toISOString() })
      .in("token", invalidos);
  }

  const intentos = aviso.intentos + 1;
  if (enviados === 0 && intentos < MAX_INTENTOS) {
    // Nada llegó: se reintenta en la próxima pasada.
    await db.from("avisos_app").update({ estado: "pendiente", intentos, destinatarios: tokens.length, enviados: 0 }).eq("id", aviso.id);
    resumen.reintentos++;
    return;
  }
  await db
    .from("avisos_app")
    .update({
      estado: enviados > 0 ? "enviado" : "fallido",
      destinatarios: tokens.length,
      enviados,
      intentos,
      enviado_en: new Date().toISOString(),
    })
    .eq("id", aviso.id);
  if (enviados > 0) resumen.enviados++;
  else resumen.fallidos++;
}

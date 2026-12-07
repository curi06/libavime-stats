import { NextResponse } from "next/server";
import { verificarAdminPlataforma } from "@/lib/plataforma-auth";
import { supabaseServicio } from "@/lib/liga-api";
import { LIGA_HISTORICA } from "@/lib/liga";
import { invitarUsuario } from "@/lib/invitaciones";
import { crearSupabaseServidor } from "@/lib/supabase-server";
import type { ResumenLigaPlataforma } from "@/lib/tipos-db";

export const runtime = "nodejs";

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SLUGS_RESERVADOS = new Set([
  "admin", "api", "login", "logout", "registro", "plataforma", "ligas",
  "bienvenida", "cuenta", "quinteto", "quinteto-pro", "planilla", "calendario",
  "clasificacion", "equipos", "estadisticas", "jugadores", "mvp", "partidos",
  "resultados", "galeria", "ayuda", "precios", "contacto", "terminos", "privacidad",
  "static", "public",
]);
const ESTADOS = ["activa", "pendiente", "suspendida"];

/** Panel de plataforma: solicitudes y ligas. */
export async function GET() {
  const acceso = await verificarAdminPlataforma();
  if (acceso.respuesta) return acceso.respuesta;

  const servicio = supabaseServicio();
  const [solicitudes, ligas] = await Promise.all([
    servicio.from("solicitudes_liga").select("*").order("creada_en", { ascending: false }).limit(200),
    servicio
      .from("ligas")
      .select("id, slug, nombre, nombre_corto, ciudad, estado, plan, creada_en, logo_url")
      .order("creada_en", { ascending: true }),
  ]);
  if (solicitudes.error || ligas.error) {
    console.error(solicitudes.error ?? ligas.error);
    return NextResponse.json({ error: "No se pudo cargar el panel." }, { status: 500 });
  }
  // resumen_plataforma() comprueba es_admin_plataforma(): va con la sesión de la persona, no con la llave de servicio.
  const { data: resumenes, error: errorResumen } = await (await crearSupabaseServidor()).rpc("resumen_plataforma");
  if (errorResumen) console.error("Error leyendo resumen_plataforma:", errorResumen);
  const planes = Object.fromEntries(
    ((resumenes ?? []) as ResumenLigaPlataforma[]).map((r) => [r.liga_id, r])
  );

  const metricas = Object.fromEntries(
    await Promise.all(
      (ligas.data ?? []).map(async (l) => {
        const m = await metricasDeLiga(servicio, l.id);
        // Equipos y jugadores cuentan solo los activos (los toma del consumo de la suscripción).
        const consumo = planes[l.id]?.consumo;
        if (consumo) {
          m.equipos = Number(consumo.equipos);
          m.jugadores = Number(consumo.jugadores);
        }
        return [l.id, m];
      })
    )
  );
  return NextResponse.json({ solicitudes: solicitudes.data, ligas: ligas.data, metricas, planes });
}

type Servicio = ReturnType<typeof supabaseServicio>;

/** Conteos de uso de una liga y su última actividad (partido o estadística). */
async function metricasDeLiga(servicio: Servicio, ligaId: string) {
  const contar = async (tabla: string, filtro?: [string, string]) => {
    let consulta = servicio.from(tabla).select("*", { count: "exact", head: true }).eq("liga_id", ligaId);
    if (filtro) consulta = consulta.eq(filtro[0], filtro[1]);
    return (await consulta).count ?? 0;
  };
  const ultima = async (tabla: string) =>
    (
      await servicio
        .from(tabla)
        .select("created_at")
        .eq("liga_id", ligaId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
    ).data?.created_at ?? null;

  const [equipos, jugadores, partidos, finalizados, miembros, ultimoPartido, ultimaEstadistica] =
    await Promise.all([
      contar("equipos"),
      contar("jugadores"),
      contar("partidos"),
      contar("partidos", ["estado", "Finalizado"]),
      contar("miembros_liga"),
      ultima("partidos"),
      ultima("estadisticas_partido"),
    ]);
  const fechas = [ultimoPartido, ultimaEstadistica].filter(Boolean) as string[];
  return {
    equipos,
    jugadores,
    partidos,
    finalizados,
    miembros,
    ultima_actividad: fechas.sort().at(-1) ?? null,
  };
}

/**
 * Acciones:
 *  { accion: "aprobar", solicitud_id, slug }  → crea la liga, su primera
 *     temporada e invita al contacto como administrador.
 *  { accion: "rechazar", solicitud_id }
 *  { accion: "estado", liga_id, estado }      → activar / suspender.
 */
export async function POST(request: Request) {
  const acceso = await verificarAdminPlataforma();
  if (acceso.respuesta) return acceso.respuesta;

  const cuerpo = await request.json().catch(() => ({}));
  const servicio = supabaseServicio();

  try {
    if (cuerpo.accion === "estado") {
      if (!ESTADOS.includes(cuerpo.estado)) {
        return NextResponse.json({ error: "Estado no válido." }, { status: 400 });
      }
      const { data: liga } = await servicio.from("ligas").select("slug").eq("id", cuerpo.liga_id).maybeSingle();
      if (!liga) return NextResponse.json({ error: "La liga no existe." }, { status: 404 });
      if (liga.slug === LIGA_HISTORICA && cuerpo.estado !== "activa") {
        return NextResponse.json({ error: "La liga principal no se puede desactivar desde aquí." }, { status: 409 });
      }
      const { error } = await servicio
        .from("ligas")
        .update({ estado: cuerpo.estado, ...(cuerpo.estado === "activa" ? { aprobada_en: new Date().toISOString() } : {}) })
        .eq("id", cuerpo.liga_id);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    const { data: solicitud } = await servicio
      .from("solicitudes_liga")
      .select("*")
      .eq("id", cuerpo.solicitud_id)
      .maybeSingle();
    if (!solicitud) return NextResponse.json({ error: "La solicitud no existe." }, { status: 404 });
    if (solicitud.estado !== "pendiente") {
      return NextResponse.json({ error: "Esta solicitud ya fue revisada." }, { status: 409 });
    }

    if (cuerpo.accion === "rechazar") {
      const { error } = await servicio
        .from("solicitudes_liga")
        .update({ estado: "rechazada", revisada_en: new Date().toISOString() })
        .eq("id", solicitud.id);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    if (cuerpo.accion !== "aprobar") {
      return NextResponse.json({ error: "Acción no válida." }, { status: 400 });
    }

    const slug = String(cuerpo.slug ?? solicitud.slug_deseado ?? "").trim().toLowerCase();
    if (!SLUG.test(slug) || slug.length < 3 || slug.length > 40) {
      return NextResponse.json(
        { error: "La dirección debe tener 3–40 letras minúsculas, números o guiones." },
        { status: 400 }
      );
    }
    if (SLUGS_RESERVADOS.has(slug)) {
      return NextResponse.json({ error: "Esa dirección está reservada." }, { status: 409 });
    }

    const { data: ligaConSlug, error: errorSlug } = await servicio
      .from("ligas")
      .select("id")
      .eq("slug", slug)
      .maybeSingle();
    if (errorSlug) {
      console.error("Error comprobando la dirección de liga:", errorSlug);
      return NextResponse.json({ error: "No se pudo comprobar la dirección." }, { status: 500 });
    }
    if (ligaConSlug) {
      return NextResponse.json({ error: "Esa dirección ya está en uso." }, { status: 409 });
    }

    // Resolver primero al administrador; si falla Auth, no se crea una liga huérfana.
    const correo = String(solicitud.contacto_correo).toLowerCase();
    const { data: existente, error: errorExistente } = await servicio.rpc("usuario_por_correo", {
      p_correo: correo,
    });
    if (errorExistente) {
      console.error("Error buscando al administrador de la solicitud:", errorExistente);
      return NextResponse.json({ error: "No se pudo verificar la cuenta administradora." }, { status: 500 });
    }
    let usuarioId = (existente as string | null) ?? null;
    let enlace: string | undefined;
    if (!usuarioId) {
      const origen = new URL(request.url).origin;
      const resultado = await invitarUsuario(
        servicio,
        correo,
        solicitud.contacto_nombre,
        `${origen}/bienvenida?liga=${encodeURIComponent(slug)}`
      );
      if (resultado.error !== undefined) {
        return NextResponse.json(
          { error: "No se pudo invitar al administrador; la solicitud sigue pendiente." },
          { status: 502 }
        );
      } else {
        usuarioId = resultado.usuarioId;
        enlace = resultado.enlace;
      }
    }

    // La función confirma en una transacción liga, temporada, administrador y solicitud.
    const { data: liga, error: errorAprobacion } = await servicio.rpc("aprobar_solicitud_liga", {
      p_solicitud_id: solicitud.id,
      p_slug: slug,
      p_usuario_id: usuarioId,
    });
    if (errorAprobacion?.code === "P0001" && errorAprobacion.message.includes("solicitud_ya_revisada")) {
      const { data: estadoActual, error: errorEstado } = await servicio
        .from("solicitudes_liga")
        .select("estado, liga_id")
        .eq("id", solicitud.id)
        .maybeSingle();
      if (!errorEstado && estadoActual?.estado === "aprobada" && estadoActual.liga_id) {
        const { data: ligaExistente, error: errorLigaExistente } = await servicio
          .from("ligas")
          .select("id, slug")
          .eq("id", estadoActual.liga_id)
          .maybeSingle();
        if (!errorLigaExistente && ligaExistente) {
          return NextResponse.json({ ok: true, liga: ligaExistente, idempotente: true });
        }
      }
    }

    if (errorAprobacion) {
      console.error("Error aprobando solicitud de liga:", errorAprobacion);
      const mensaje = errorAprobacion?.code === "23505"
        ? "Esa dirección ya está en uso."
        : errorAprobacion?.code === "23514"
          ? "Esa dirección está reservada o no es válida."
          : "No se confirmó la aprobación. Comprueba el estado de la solicitud antes de reintentar; la invitación pudo enviarse.";
      const status = errorAprobacion.code === "23505" || errorAprobacion.code === "23514" ? 409 : 500;
      return NextResponse.json({ error: mensaje }, { status });
    }
    if (!liga || typeof liga !== "object" || !("id" in liga) || !("slug" in liga)) {
      console.error("La aprobación devolvió una respuesta inesperada.");
      return NextResponse.json(
        { error: "No se pudo confirmar la aprobación. Comprueba la solicitud antes de repetir la acción." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { ok: true, liga, enlace, correo },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error en el panel de plataforma:", error);
    return NextResponse.json({ error: "La operación no se pudo completar." }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { verificarAdministrador } from "@/lib/admin-auth";
import { resolverLiga, supabaseServicio, type LigaApi } from "@/lib/liga-api";
import { invitarUsuario } from "@/lib/invitaciones";
import { LIGA_HISTORICA } from "@/lib/liga";
import { exigirCupo, exigirEscritura, exigirFuncion, respuestaErrorPlan } from "@/lib/plan";
import { urlPlataformaDesde } from "@/lib/dominio";

export const runtime = "nodejs";

/** Roles de tesorería: sin planilla, sin equipo, no cuentan para los límites del plan; exigen la función "tesoreria". */
const esRolTesoreria = (rol: unknown) => rol === "Tesorero" || rol === "Asistencia";

const ROLES = ["Administrador", "Planilla", "Consulta", "Entrenador", "Tesorero", "Asistencia"] as const;
type Rol = (typeof ROLES)[number];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

async function prepararLiga(request: Request, cuerpo?: { liga?: unknown }, accion = "administrar miembros") {
  const slug = (typeof cuerpo?.liga === "string" ? cuerpo.liga : null) ??
    new URL(request.url).searchParams.get("liga");
  const ligaRes = await resolverLiga(slug);
  if (ligaRes.respuesta) return { respuesta: ligaRes.respuesta };
  const acceso = await verificarAdministrador(accion, ligaRes.liga, request.method !== "GET");
  if (acceso.respuesta) return { respuesta: acceso.respuesta };
  return { liga: ligaRes.liga, usuario: acceso.user };
}

/** ¿Quedaría la liga sin ningún administrador activo? */
async function quedariaSinAdministrador(liga: LigaApi, usuarioId: string) {
  const { data } = await supabaseServicio()
    .from("miembros_liga")
    .select("usuario_id")
    .eq("liga_id", liga.id)
    .eq("rol", "Administrador")
    .eq("activo", true);
  const otros = (data ?? []).filter((m) => m.usuario_id !== usuarioId);
  return otros.length === 0;
}

/** Convierte el valor recibido en un id de equipo entero positivo (null si no es válido). */
function idEquipo(valor: unknown): number | null {
  const n = typeof valor === "string" && valor.trim() !== "" ? Number(valor) : valor;
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? n : null;
}

/** ¿El equipo existe en esa liga? */
async function equipoDeLaLiga(liga: LigaApi, equipoId: number) {
  const { data } = await supabaseServicio()
    .from("equipos")
    .select("id")
    .eq("liga_id", liga.id)
    .eq("id", equipoId)
    .maybeSingle();
  return Boolean(data);
}

const EQUIPO_OBLIGATORIO = {
  error: "Elige el equipo del entrenador.",
};

/** El trigger de la base de datos impide dejar a la liga sin administrador activo. */
function esErrorUltimoAdministrador(error: { code?: string; message?: string } | null) {
  return error?.code === "P0001" && String(error.message ?? "").includes("ultimo_administrador");
}

const YA_ES_MIEMBRO = {
  error: "Esa persona ya es miembro de la liga. Para cambiar su rol, usa la lista de miembros.",
  codigo: "ya_es_miembro",
};

export async function GET(request: Request) {
  try {
    const p = await prepararLiga(request, undefined, "ver los miembros");
    if (p.respuesta) return p.respuesta;

    const { data, error } = await supabaseServicio()
      .from("miembros_liga")
      .select("usuario_id, nombre, correo, rol, puede_planilla, equipo_id, activo, creado_en")
      .eq("liga_id", p.liga.id)
      .order("creado_en", { ascending: true });

    if (error) throw error;
    const miembros = data ?? [];

    if (p.liga.slug === LIGA_HISTORICA) {
      // Acceso heredado del sistema anterior (admin_usuarios). Si falla, se sigue sin estos campos.
      const { data: anteriores, error: errorAnteriores } = await supabaseServicio()
        .from("admin_usuarios")
        .select("id, nombre, correo, rol, activo, puede_planilla")
        .eq("activo", true);
      if (errorAnteriores) {
        console.error("Error leyendo admin_usuarios:", errorAnteriores);
      } else {
        const filas = anteriores ?? [];
        const porId = new Map(filas.map((f) => [f.id as string, f]));
        const idsMiembros = new Set(miembros.map((m) => m.usuario_id as string));
        const respaldo = (process.env.LIBAVIME_ADMIN_EMAIL ?? "").trim().toLowerCase();
        return NextResponse.json({
          miembros: miembros.map((m) => ({
            ...m,
            acceso_heredado: porId.has(m.usuario_id as string),
            rol_heredado: (porId.get(m.usuario_id as string)?.rol as string | undefined) ?? null,
            correo_respaldo: respaldo !== "" && String(m.correo ?? "").toLowerCase() === respaldo,
          })),
          solo_sistema_anterior: filas
            .filter((f) => !idsMiembros.has(f.id as string))
            .map((f) => ({ nombre: f.nombre, correo: f.correo, rol: f.rol })),
          yo: p.usuario.id,
        });
      }
    }

    return NextResponse.json({ miembros, yo: p.usuario.id });
  } catch (error) {
    console.error("Error listando miembros:", error);
    return NextResponse.json({ error: "No se pudieron cargar los miembros." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const cuerpo = await request.json().catch(() => ({}));
    const p = await prepararLiga(request, cuerpo, "invitar miembros");
    if (p.respuesta) return p.respuesta;

    const correo = String(cuerpo.correo ?? "").trim().toLowerCase();
    const nombre = String(cuerpo.nombre ?? "").trim().slice(0, 120);
    const rol: Rol = ROLES.includes(cuerpo.rol) ? cuerpo.rol : "Consulta";
    // Entrenador nunca anota; Administrador y Planilla sí; Consulta solo con la casilla marcada.
    const puedePlanilla = rol === "Entrenador" || esRolTesoreria(rol) ? false : rol !== "Consulta" || cuerpo.puede_planilla === true;
    const equipoId = rol === "Entrenador" ? idEquipo(cuerpo.equipo_id) : null;

    if (!CORREO.test(correo) || correo.length > 200) {
      return NextResponse.json({ error: "El correo no es válido." }, { status: 400 });
    }
    if (nombre.length < 2) {
      return NextResponse.json({ error: "Escribe el nombre de la persona." }, { status: 400 });
    }

    if (rol === "Entrenador") {
      if (equipoId === null) return NextResponse.json(EQUIPO_OBLIGATORIO, { status: 400 });
      if (!(await equipoDeLaLiga(p.liga, equipoId))) {
        return NextResponse.json({ error: "Ese equipo no pertenece a esta liga." }, { status: 400 });
      }
    }

    const soloLectura = await exigirEscritura(p.liga.id);
    if (soloLectura) return soloLectura;
    if (esRolTesoreria(rol)) {
      const sinFuncion = await exigirFuncion(p.liga.id, "tesoreria");
      if (sinFuncion) return sinFuncion;
    }
    // Recurso del plan que ocuparía el nuevo miembro (Consulta sin planilla no cuenta).
    const recurso =
      rol === "Administrador"
        ? "administradores"
        : rol === "Entrenador"
          ? "entrenadores"
          : puedePlanilla
            ? "anotadores"
            : null;

    const servicio = supabaseServicio();
    const { data: existente } = await servicio.rpc("usuario_por_correo", { p_correo: correo });
    let usuarioId = (existente as string | null) ?? null;
    let invitado = false;
    let enlace: string | undefined;

    if (usuarioId) {
      const { data: fila } = await servicio
        .from("miembros_liga")
        .select("activo")
        .eq("liga_id", p.liga.id)
        .eq("usuario_id", usuarioId)
        .maybeSingle();
      if (fila?.activo) return NextResponse.json(YA_ES_MIEMBRO, { status: 409 });
      if (fila) {
        return NextResponse.json(
          {
            error: "Esa persona está desactivada en esta liga. Reactívala desde la lista de miembros.",
            codigo: "miembro_inactivo",
          },
          { status: 409 }
        );
      }
      const sinCupo = recurso ? await exigirCupo(p.liga.id, recurso) : null;
      if (sinCupo) return sinCupo;
    } else {
      // Antes de invitar: no se manda la invitación si el miembro no cabe en el plan.
      const sinCupo = recurso ? await exigirCupo(p.liga.id, recurso) : null;
      if (sinCupo) return sinCupo;
      const origen = new URL(request.url).origin;
      const resultado = await invitarUsuario(
        servicio,
        correo,
        nombre,
        urlPlataformaDesde(origen, `/bienvenida?liga=${encodeURIComponent(p.liga.slug)}`)
      );
      if (resultado.error !== undefined) {
        return NextResponse.json({ error: "No se pudo enviar la invitación. Inténtalo de nuevo más tarde." }, { status: 502 });
      }
      usuarioId = resultado.usuarioId;
      invitado = true;
      enlace = resultado.enlace; // solo si el correo no se pudo enviar
    }

    const { error: errorMiembro } = await servicio.from("miembros_liga").insert({
      liga_id: p.liga.id,
      usuario_id: usuarioId,
      rol,
      puede_planilla: puedePlanilla,
      equipo_id: equipoId,
      activo: true,
      nombre,
      correo,
    });
    if (errorMiembro?.code === "23505") return NextResponse.json(YA_ES_MIEMBRO, { status: 409 });
    if (errorMiembro) throw errorMiembro;

    return NextResponse.json({ ok: true, invitado, enlace }, { status: 201 });
  } catch (error) {
    console.error("Error agregando miembro:", error);
    const errorPlan = respuestaErrorPlan(error);
    if (errorPlan) return errorPlan;
    return NextResponse.json({ error: "No se pudo agregar el miembro." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const cuerpo = await request.json().catch(() => ({}));
    const p = await prepararLiga(request, cuerpo, "cambiar roles");
    if (p.respuesta) return p.respuesta;

    const usuarioId = String(cuerpo.usuario_id ?? "");
    if (!UUID.test(usuarioId)) {
      return NextResponse.json({ error: "Miembro no válido." }, { status: 400 });
    }

    const cambios: Record<string, unknown> = {};
    if (cuerpo.rol !== undefined) {
      if (!ROLES.includes(cuerpo.rol)) return NextResponse.json({ error: "Rol no válido." }, { status: 400 });
      cambios.rol = cuerpo.rol;
    }
    if (typeof cuerpo.puede_planilla === "boolean") cambios.puede_planilla = cuerpo.puede_planilla;
    if (typeof cuerpo.activo === "boolean") cambios.activo = cuerpo.activo;

    // Entrenador: equipo obligatorio y sin planilla. Otro rol: sin equipo.
    if (cambios.rol === "Entrenador") {
      const equipoId = idEquipo(cuerpo.equipo_id);
      if (equipoId === null) return NextResponse.json(EQUIPO_OBLIGATORIO, { status: 400 });
      if (!(await equipoDeLaLiga(p.liga, equipoId))) {
        return NextResponse.json({ error: "Ese equipo no pertenece a esta liga." }, { status: 400 });
      }
      cambios.equipo_id = equipoId;
      cambios.puede_planilla = false;
    } else if (cambios.rol !== undefined) {
      cambios.equipo_id = null;
      if (esRolTesoreria(cambios.rol)) {
        const sinFuncion = await exigirFuncion(p.liga.id, "tesoreria");
        if (sinFuncion) return sinFuncion;
        cambios.puede_planilla = false;
      }
    } else if (cuerpo.equipo_id !== undefined) {
      // Solo cambia el equipo: el miembro debe ser ya un entrenador.
      const equipoId = idEquipo(cuerpo.equipo_id);
      if (equipoId === null) return NextResponse.json(EQUIPO_OBLIGATORIO, { status: 400 });
      if (!(await equipoDeLaLiga(p.liga, equipoId))) {
        return NextResponse.json({ error: "Ese equipo no pertenece a esta liga." }, { status: 400 });
      }
      const { data: actual } = await supabaseServicio()
        .from("miembros_liga")
        .select("rol")
        .eq("liga_id", p.liga.id)
        .eq("usuario_id", usuarioId)
        .maybeSingle();
      if (!actual) return NextResponse.json({ error: "El miembro no existe." }, { status: 404 });
      if (actual.rol !== "Entrenador") {
        return NextResponse.json({ error: "Solo un entrenador tiene equipo asignado." }, { status: 400 });
      }
      cambios.equipo_id = equipoId;
    }
    if (Object.keys(cambios).length === 0) {
      return NextResponse.json({ error: "No hay cambios." }, { status: 400 });
    }

    const dejaDeSerAdmin =
      (cambios.rol !== undefined && cambios.rol !== "Administrador") || cambios.activo === false;
    if (dejaDeSerAdmin && (await quedariaSinAdministrador(p.liga, usuarioId))) {
      return NextResponse.json(
        { error: "La liga debe tener al menos un administrador activo." },
        { status: 409 }
      );
    }

    const { data, error } = await supabaseServicio()
      .from("miembros_liga")
      .update(cambios)
      .eq("liga_id", p.liga.id)
      .eq("usuario_id", usuarioId)
      .select("usuario_id");
    if (esErrorUltimoAdministrador(error)) {
      return NextResponse.json(
        { error: "La liga debe tener al menos un administrador activo." },
        { status: 409 }
      );
    }
    if (String(error?.message ?? "").includes("ENTRENADOR_EQUIPO_NO_VALIDO")) {
      return NextResponse.json({ error: "Ese equipo no pertenece a esta liga." }, { status: 400 });
    }
    if (error) throw error;
    if (!data?.length) return NextResponse.json({ error: "El miembro no existe." }, { status: 404 });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error actualizando miembro:", error);
    const errorPlan = respuestaErrorPlan(error);
    if (errorPlan) return errorPlan;
    return NextResponse.json({ error: "No se pudo actualizar el miembro." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const p = await prepararLiga(request, undefined, "quitar miembros");
    if (p.respuesta) return p.respuesta;

    const usuarioId = new URL(request.url).searchParams.get("usuario") ?? "";
    if (!UUID.test(usuarioId)) {
      return NextResponse.json({ error: "Miembro no válido." }, { status: 400 });
    }
    if (await quedariaSinAdministrador(p.liga, usuarioId)) {
      return NextResponse.json(
        { error: "No puedes quitar al último administrador de la liga." },
        { status: 409 }
      );
    }

    const { error } = await supabaseServicio()
      .from("miembros_liga")
      .delete()
      .eq("liga_id", p.liga.id)
      .eq("usuario_id", usuarioId);
    if (esErrorUltimoAdministrador(error)) {
      return NextResponse.json(
        { error: "No puedes quitar al último administrador de la liga." },
        { status: 409 }
      );
    }
    if (error) throw error;

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error quitando miembro:", error);
    const errorPlan = respuestaErrorPlan(error);
    if (errorPlan) return errorPlan;
    return NextResponse.json({ error: "No se pudo quitar el miembro." }, { status: 500 });
  }
}

import { after, NextResponse } from "next/server";
import { supabaseServicio } from "@/lib/liga-api";
import { avisarPlataforma, NOMBRE_PLAN_CORREO } from "@/lib/correo";
import { CODIGOS_PLAN } from "@/lib/planes";
import { esSlugReservado } from "@/lib/dominio";

export const runtime = "nodejs";

const CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MAX_SOLICITUDES_POR_HORA = 30;
const texto = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

/** Formulario público: una liga solicita su cuenta en 5Pro Sport. */
export async function POST(request: Request) {
  try {
    const cuerpo = await request.json().catch(() => ({}));

    // Campo trampa: las personas no lo ven; los robots suelen llenarlo.
    if (texto(cuerpo.sitio_web, 200)) {
      return NextResponse.json({ ok: true }, { status: 201 });
    }

    const solicitud = {
      nombre_liga: texto(cuerpo.nombre_liga, 120),
      slug_deseado: texto(cuerpo.slug_deseado, 40).toLowerCase().replace(/[^a-z0-9-]/g, "") || null,
      ciudad: texto(cuerpo.ciudad, 80) || null,
      contacto_nombre: texto(cuerpo.contacto_nombre, 120),
      contacto_correo: texto(cuerpo.contacto_correo, 200).toLowerCase(),
      contacto_telefono: texto(cuerpo.contacto_telefono, 30) || null,
      mensaje: texto(cuerpo.mensaje, 1000) || null,
      plan_deseado: (CODIGOS_PLAN as readonly string[]).includes(cuerpo.plan_deseado) ? String(cuerpo.plan_deseado) : null,
    };

    // Una dirección reservada no se guarda: la plataforma asignará otra al aprobar.
    if (solicitud.slug_deseado && esSlugReservado(solicitud.slug_deseado)) solicitud.slug_deseado = null;

    if (solicitud.nombre_liga.length < 3) {
      return NextResponse.json({ error: "Escribe el nombre de la liga." }, { status: 400 });
    }
    if (solicitud.contacto_nombre.length < 2) {
      return NextResponse.json({ error: "Escribe tu nombre." }, { status: 400 });
    }
    if (!CORREO.test(solicitud.contacto_correo)) {
      return NextResponse.json({ error: "El correo no es válido." }, { status: 400 });
    }

    const servicio = supabaseServicio();

    // Límite simple contra abuso: máximo 3 solicitudes pendientes por correo.
    const { count, error: errorConteo } = await servicio
      .from("solicitudes_liga")
      .select("id", { count: "exact", head: true })
      .eq("contacto_correo", solicitud.contacto_correo)
      .eq("estado", "pendiente");
    if (errorConteo) {
      console.error("Error verificando el límite de solicitudes:", errorConteo);
      return NextResponse.json(
        { error: "No se pudo verificar el límite de solicitudes. Inténtalo más tarde." },
        { status: 503 }
      );
    }
    if ((count ?? 0) >= 3) {
      return NextResponse.json(
        { error: "Ya recibimos tus solicitudes. Te contactaremos pronto." },
        { status: 429 }
      );
    }

    // Tope global por hora: un ataque que rote correos no puede llenar la tabla.
    // (Un límite en memoria no sirve en Vercel: cada instancia tiene la suya.)
    const haceUnaHora = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count: ultimaHora, error: errorHora } = await servicio
      .from("solicitudes_liga")
      .select("id", { count: "exact", head: true })
      .gte("creada_en", haceUnaHora);
    if (errorHora) {
      console.error("Error verificando el tope por hora de solicitudes:", errorHora);
      return NextResponse.json(
        { error: "No se pudo verificar el límite de solicitudes. Inténtalo más tarde." },
        { status: 503 }
      );
    }
    if ((ultimaHora ?? 0) >= MAX_SOLICITUDES_POR_HORA) {
      return NextResponse.json(
        { error: "Estamos recibiendo muchas solicitudes. Inténtalo de nuevo en una hora." },
        { status: 429 }
      );
    }

    const { error } = await servicio.from("solicitudes_liga").insert(solicitud);
    if (error) throw error;

    // Aviso por correo a la plataforma, después de responder. Tope diario para
    // que un abuso del formulario público no agote los envíos.
    after(async () => {
      const desde = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { count: recientes } = await servicio
        .from("solicitudes_liga")
        .select("id", { count: "exact", head: true })
        .gte("creada_en", desde);
      if ((recientes ?? 0) > 20) return;
      await avisarPlataforma({
        asunto: `Nueva solicitud de liga: ${solicitud.nombre_liga}`,
        lineas: [
          `La liga «${solicitud.nombre_liga}» pidió su cuenta en 5Pro Sport.`,
          `Plan deseado: ${solicitud.plan_deseado ? NOMBRE_PLAN_CORREO[solicitud.plan_deseado] ?? solicitud.plan_deseado : "sin elegir"}.`,
          "Los datos de contacto están en el panel de la plataforma.",
        ],
        enlace: "/plataforma",
        textoEnlace: "Revisar la solicitud",
      });
    });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.error("Error registrando solicitud:", error);
    return NextResponse.json({ error: "No se pudo enviar la solicitud." }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { crearSupabaseServidor } from "@/lib/supabase-server";
import { avisarPlataforma } from "@/lib/correo";

export const runtime = "nodejs";

// Solicitud de eliminación de cuenta (regla 5.1.1 de Apple). No borra nada:
// avisa a la plataforma, que la atiende a mano (la persona puede ser la única
// administradora de una liga). Una solicitud por usuario cada 24 h (memoria del proceso).
const VENTANA_MS = 24 * 60 * 60 * 1000;
const recientes = new Map<string, number>();

export async function POST() {
  const supabase = await crearSupabaseServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Inicia sesión para continuar." }, { status: 401 });

  const ahora = Date.now();
  for (const [id, hora] of recientes) if (ahora - hora > VENTANA_MS) recientes.delete(id);
  if (recientes.has(user.id)) {
    return NextResponse.json({
      mensaje: "Ya recibimos tu solicitud. Tu cuenta y tus datos personales se eliminarán en un máximo de 7 días.",
    });
  }

  const { data: membresias } = await supabase
    .from("miembros_liga")
    .select("rol, ligas(slug)")
    .eq("usuario_id", user.id)
    .eq("activo", true);
  const ligas = ((membresias ?? []) as unknown as { rol: string; ligas: { slug: string } | null }[])
    .map((m) => (m.ligas ? `${m.ligas.slug} (${m.rol})` : null))
    .filter((x): x is string => !!x);

  const enviado = await avisarPlataforma({
    asunto: "Solicitud de eliminación de cuenta",
    lineas: [
      `Una persona pidió eliminar su cuenta. Id de usuario: ${user.id}.`,
      ligas.length > 0 ? `Ligas de las que es miembro: ${ligas.join(", ")}.` : "No es miembro de ninguna liga.",
      "Atender en un máximo de 7 días. Revisa si es la única administradora de alguna liga antes de borrar.",
    ],
    enlace: "/plataforma",
    textoEnlace: "Abrir la plataforma",
  });
  if (!enviado) {
    return NextResponse.json(
      { error: "No pudimos registrar tu solicitud. Inténtalo de nuevo en unos minutos." },
      { status: 503 }
    );
  }

  recientes.set(user.id, ahora);
  return NextResponse.json({
    mensaje: "Recibimos tu solicitud. Tu cuenta y tus datos personales se eliminarán en un máximo de 7 días.",
  });
}

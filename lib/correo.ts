// Correos automáticos de la plataforma (Resend, por su API web: sin dependencias).
// Solo en el servidor. Si faltan las variables, no se envía nada (y no falla).
//
//   RESEND_API_KEY      llave de Resend (la pone EMMI en Vercel; nunca en el código)
//   CORREO_AVISOS_DE    remitente, p. ej. "Quinteto Pro <avisos@su-dominio>"
//                       (sin dominio propio: "Quinteto Pro <onboarding@resend.dev>",
//                       que solo puede enviar al correo de la cuenta de Resend)
//   CORREO_AVISOS_PARA  correo de EMMI que recibe los avisos de la plataforma
//
// Los avisos llevan lo mínimo (nombre de la liga, plan, monto) y un enlace a
// /plataforma: los datos personales se consultan allí, no viajan por correo.

const SITIO = process.env.NEXT_PUBLIC_SITIO_URL?.trim() || "https://libavime.vercel.app";

function escapar(texto: string) {
  return texto.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export const NOMBRE_PLAN_CORREO: Record<string, string> = {
  free_trial: "Free Trial",
  basico: "Básico",
  liga: "Liga",
  liga_pro: "Liga Pro",
};

type Aviso = {
  asunto: string;
  /** Líneas del cuerpo (texto plano; se escapan para el HTML). */
  lineas: string[];
  /** Ruta del sitio para el botón, p. ej. "/plataforma". */
  enlace: string;
  textoEnlace: string;
};

/** Envía un aviso a EMMI. Nunca lanza: registra el fallo y sigue. */
export async function avisarPlataforma(aviso: Aviso): Promise<boolean> {
  const clave = process.env.RESEND_API_KEY?.trim();
  const de = process.env.CORREO_AVISOS_DE?.trim();
  const para = process.env.CORREO_AVISOS_PARA?.trim();
  if (!clave || !de || !para) return false;

  const url = `${SITIO}${aviso.enlace}`;
  const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.5;color:#111">
${aviso.lineas.map((l) => `<p style="margin:0 0 10px">${escapar(l)}</p>`).join("\n")}
<p style="margin:18px 0"><a href="${escapar(url)}" style="background:#111;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">${escapar(aviso.textoEnlace)}</a></p>
<p style="margin:0;color:#666;font-size:12px">Aviso automático de Quinteto Pro.</p>
</div>`;
  const texto = `${aviso.lineas.join("\n")}\n\n${aviso.textoEnlace}: ${url}\n\nAviso automático de Quinteto Pro.`;

  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: de, to: [para], subject: aviso.asunto, html, text: texto }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) {
      console.error("Correo de aviso no enviado:", r.status, (await r.text()).slice(0, 200));
      return false;
    }
    return true;
  } catch (e) {
    console.error("Correo de aviso no enviado:", e instanceof Error ? e.message : e);
    return false;
  }
}

import { after, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { resolverLiga, supabaseServicio } from "@/lib/liga-api";
import { verificarAdministrador } from "@/lib/admin-auth";
import { formatoPrecio, traducirErrorPago } from "@/lib/planes";
import { avisarPlataforma, NOMBRE_PLAN_CORREO } from "@/lib/correo";

export const runtime = "nodejs";

const BUCKET = "comprobantes";
const MAX_BYTES = 5 * 1024 * 1024;
const PLANES = ["basico", "liga", "liga_pro"];
const CICLOS = ["mensual", "anual"];
const METODOS = ["transferencia", "deposito", "efectivo", "paypal", "otro"];

type TipoArchivo = { mime: string; ext: string };

/** Detecta el tipo real por la firma de los bytes (no por el MIME declarado). */
function detectarTipo(b: Uint8Array): TipoArchivo | null {
  const es = (inicio: number, ...bytes: number[]) => bytes.every((v, i) => b[inicio + i] === v);
  if (b.length < 12) return null;
  if (es(0, 0xff, 0xd8, 0xff)) return { mime: "image/jpeg", ext: "jpg" };
  if (es(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { mime: "image/png", ext: "png" };
  if (es(0, 0x52, 0x49, 0x46, 0x46) && es(8, 0x57, 0x45, 0x42, 0x50)) return { mime: "image/webp", ext: "webp" };
  if (es(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return { mime: "application/pdf", ext: "pdf" };
  return null;
}

const error = (mensaje: string, status: number) => NextResponse.json({ error: mensaje }, { status });

/** Registra un pago con su comprobante (solo administradores de la liga; también en solo lectura). */
export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return error("Solicitud no válida.", 400);
  }

  const texto = (k: string) => String(form.get(k) ?? "").trim();
  const resuelta = await resolverLiga(texto("liga"));
  if (resuelta.respuesta) return resuelta.respuesta;
  const liga = resuelta.liga;

  const acceso = await verificarAdministrador("registrar pagos", liga, true);
  if (acceso.respuesta) return acceso.respuesta;

  const plan = texto("plan_codigo");
  const ciclo = texto("ciclo");
  const metodo = texto("metodo");
  const referencia = texto("referencia");
  const fecha = texto("fecha_comprobante");
  const monto = Number(texto("monto_dop"));
  const archivo = form.get("archivo");

  if (!PLANES.includes(plan)) return error("Elige un plan válido.", 400);
  if (!CICLOS.includes(ciclo)) return error("Elige un ciclo válido.", 400);
  if (!METODOS.includes(metodo)) return error("Elige un método de pago válido.", 400);
  if (!Number.isFinite(monto) || monto <= 0 || monto > 99_999_999) return error("El monto debe ser mayor que cero.", 400);
  if (referencia.length > 120) return error("La referencia es demasiado larga (máximo 120 caracteres).", 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(`${fecha}T00:00:00Z`))) {
    return error("La fecha del comprobante no es válida.", 400);
  }
  if (!(archivo instanceof File) || archivo.size === 0) return error("Adjunta el comprobante.", 400);
  if (archivo.size > MAX_BYTES) return error("El comprobante supera los 5 MB.", 400);

  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const tipo = detectarTipo(bytes);
  if (!tipo) return error("El comprobante debe ser una imagen JPG, PNG, WebP o un PDF.", 400);

  const servicio = supabaseServicio();
  const ruta = `${liga.id}/${randomUUID()}.${tipo.ext}`;
  const subida = await servicio.storage.from(BUCKET).upload(ruta, bytes, { contentType: tipo.mime, upsert: false });
  if (subida.error) {
    console.error("Error subiendo comprobante:", subida.error);
    return error("No se pudo subir el comprobante.", 500);
  }

  const { data, error: fallo } = await servicio
    .from("pagos")
    .insert({
      liga_id: liga.id,
      plan_codigo: plan,
      ciclo,
      monto_dop: monto,
      monto_esperado_dop: 0, // lo fija el trigger desde el catálogo
      metodo,
      referencia: referencia || null,
      fecha_comprobante: fecha,
      comprobante_ruta: ruta,
      registrado_por: acceso.user.id,
    })
    .select("*")
    .single();

  if (fallo || !data) {
    await servicio.storage.from(BUCKET).remove([ruta]);
    const mensaje = traducirErrorPago(fallo);
    const conocido = /PAGO_|SUSCRIPCION_/.test(fallo?.message ?? "");
    if (!conocido) console.error("Error registrando el pago:", fallo);
    return error(conocido ? mensaje : "No se pudo registrar el pago.", (fallo?.message ?? "").includes("PAGO_MAXIMO_PENDIENTES") ? 409 : conocido ? 400 : 500);
  }

  // Aviso por correo a la plataforma para que confirme el pago (después de responder).
  after(async () => {
    const { data: datosLiga } = await servicio.from("ligas").select("nombre").eq("id", liga.id).maybeSingle();
    const nombreLiga = datosLiga?.nombre ?? liga.slug;
    await avisarPlataforma({
      asunto: `Pago reportado: ${nombreLiga}`,
      lineas: [
        `La liga «${nombreLiga}» reportó un pago y espera su confirmación.`,
        `Plan ${NOMBRE_PLAN_CORREO[plan] ?? plan}, ${ciclo === "anual" ? "anual" : "mensual"}: ${formatoPrecio(monto)}.`,
        "El comprobante está en el panel de la plataforma.",
      ],
      enlace: "/plataforma",
      textoEnlace: "Revisar el pago",
    });
  });

  return NextResponse.json({ pago: data }, { status: 201 });
}

/** Lista los pagos de la liga o entrega un enlace firmado (60 s) a un comprobante. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const resuelta = await resolverLiga(params.get("liga"));
  if (resuelta.respuesta) return resuelta.respuesta;
  const liga = resuelta.liga;

  const acceso = await verificarAdministrador("ver los pagos", liga);
  if (acceso.respuesta) return acceso.respuesta;

  const servicio = supabaseServicio();
  const pagoId = params.get("comprobante");

  if (pagoId) {
    if (!/^[0-9a-f-]{36}$/i.test(pagoId)) return error("Pago no válido.", 400);
    const { data: pago } = await servicio
      .from("pagos")
      .select("comprobante_ruta")
      .eq("id", pagoId)
      .eq("liga_id", liga.id)
      .maybeSingle();
    if (!pago?.comprobante_ruta) return error("No hay comprobante para ese pago.", 404);
    const { data, error: fallo } = await servicio.storage.from(BUCKET).createSignedUrl(pago.comprobante_ruta, 60);
    if (fallo || !data) return error("No se pudo abrir el comprobante.", 500);
    return NextResponse.json({ url: data.signedUrl });
  }

  const { data, error: fallo } = await servicio
    .from("pagos")
    .select("*")
    .eq("liga_id", liga.id)
    .order("registrado_en", { ascending: false })
    .limit(100);
  if (fallo) {
    console.error("Error listando pagos:", fallo);
    return error("No se pudieron cargar los pagos.", 500);
  }
  return NextResponse.json({ pagos: data ?? [] });
}

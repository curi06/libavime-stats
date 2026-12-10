import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { supabaseServicio } from "@/lib/liga-api";
import { procesarCola } from "@/lib/avisos-app";

export const runtime = "nodejs";
export const maxDuration = 60;

const sha = (v: string) => createHash("sha256").update(v).digest();

async function manejar(request: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto) return NextResponse.json({ error: "El proceso no está configurado." }, { status: 503 });

  const recibido = request.headers.get("authorization") ?? "";
  // Se comparan resúmenes del mismo largo para que el tiempo no dependa del contenido.
  if (!timingSafeEqual(sha(recibido), sha(`Bearer ${secreto}`))) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  let encolados: number | null = null;
  if (new URL(request.url).searchParams.get("recordatorios") === "1") {
    const { data, error } = await supabaseServicio().rpc("encolar_recordatorios_app");
    if (error) console.error("Error encolando recordatorios:", error.message);
    else encolados = typeof data === "number" ? data : null;
  }

  const resumen = await procesarCola();
  return NextResponse.json({ ok: true, recordatorios_encolados: encolados, ...resumen });
}

export const POST = manejar;
export const GET = manejar;

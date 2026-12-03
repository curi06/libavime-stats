import { NextResponse } from "next/server";
import { verificarAdministrador } from "@/lib/admin-auth";
import { resolverLiga } from "@/lib/liga-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CABECERAS = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  try {
    const ligaRes = await resolverLiga(new URL(request.url).searchParams.get("liga"));
    if (ligaRes.respuesta) return ligaRes.respuesta;
    const acceso = await verificarAdministrador("consultar el rol", ligaRes.liga);
    return NextResponse.json(
      { esAdministrador: !acceso.respuesta },
      { headers: CABECERAS }
    );
  } catch (error) {
    console.error("Error en GET de soy-admin:", error);
    return NextResponse.json({ esAdministrador: false }, { headers: CABECERAS });
  }
}

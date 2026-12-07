import { NextResponse } from "next/server";
import { supabaseServicio } from "@/lib/liga-api";
import { esErrorDePlan, traducirErrorPlan } from "@/lib/planes";

// Solo servidor: comprobaciones del plan para las rutas /api.

const TEXTO_SOLO_LECTURA = traducirErrorPlan("SOLO_LECTURA");
const TEXTO_FUNCION = traducirErrorPlan("FUNCION_NO_INCLUIDA");

export type RecursoPlan = "equipos" | "jugadores" | "administradores" | "anotadores" | "entrenadores" | "almacenamiento";

/** 402 si la suscripción venció (solo lectura); null si se puede escribir. */
export async function exigirEscritura(ligaId: string): Promise<NextResponse | null> {
  const { data, error } = await supabaseServicio().rpc("liga_puede_escribir", { p_liga: ligaId });
  if (error) {
    console.error("Error verificando el plan:", error);
    return NextResponse.json({ error: "No se pudo verificar el plan de la liga." }, { status: 500 });
  }
  if (data === false) {
    return NextResponse.json({ error: TEXTO_SOLO_LECTURA, codigo: "SOLO_LECTURA" }, { status: 402 });
  }
  return null;
}

/** 403 si el plan de la liga no incluye la función; null si la incluye. */
export async function exigirFuncion(ligaId: string, funcion: string): Promise<NextResponse | null> {
  const { data, error } = await supabaseServicio().rpc("funciones_liga", { p_liga: ligaId });
  if (error) {
    console.error("Error verificando las funciones del plan:", error);
    return NextResponse.json({ error: "No se pudo verificar el plan de la liga." }, { status: 500 });
  }
  if (!Array.isArray(data) || !data.includes(funcion)) {
    return NextResponse.json({ error: TEXTO_FUNCION, codigo: "FUNCION_NO_INCLUIDA" }, { status: 403 });
  }
  return null;
}

/** 402 si ocupar un cupo más del recurso supera el límite del plan; null si cabe. */
export async function exigirCupo(ligaId: string, recurso: RecursoPlan): Promise<NextResponse | null> {
  const sb = supabaseServicio();
  const [plan, consumo] = await Promise.all([
    sb.rpc("plan_de_liga", { p_liga: ligaId }),
    sb.rpc("consumo_liga", { p_liga: ligaId }),
  ]);
  if (plan.error || consumo.error) {
    console.error("Error verificando el consumo del plan:", plan.error ?? consumo.error);
    return NextResponse.json({ error: "No se pudo verificar el plan de la liga." }, { status: 500 });
  }
  // plan_de_liga devuelve una fila (objeto) de planes
  const fila = (Array.isArray(plan.data) ? plan.data[0] : plan.data) as Record<string, number | null> | null;
  const c = (consumo.data ?? {}) as Record<string, number | string | null>;
  const campoMax = recurso === "almacenamiento" ? "max_almacenamiento_mb" : `max_${recurso}`;
  const maximo = fila?.[campoMax] ?? null;
  if (maximo == null) return null; // ilimitado
  const uso = Number(c[recurso === "almacenamiento" ? "almacenamiento_mb" : recurso] ?? 0);
  if (uso < maximo) return null;
  if (recurso === "almacenamiento") {
    return NextResponse.json(
      {
        error: "El almacenamiento de tu plan está lleno. Libera espacio o cambia de plan en Mi plan.",
        codigo: "LIMITE_PLAN",
      },
      { status: 402 }
    );
  }
  return NextResponse.json(
    { error: traducirErrorPlan(`LIMITE_PLAN:${recurso}:${maximo}`), codigo: "LIMITE_PLAN" },
    { status: 402 }
  );
}

/** Si el error de la base es del plan, devuelve su respuesta 402/403; si no, null. */
export function respuestaErrorPlan(error: unknown): NextResponse | null {
  if (!esErrorDePlan(error)) return null;
  const m = typeof error === "string" ? error : String((error as { message?: unknown })?.message ?? "");
  const codigo = m.includes("SOLO_LECTURA")
    ? "SOLO_LECTURA"
    : m.includes("FUNCION_NO_INCLUIDA")
      ? "FUNCION_NO_INCLUIDA"
      : "LIMITE_PLAN";
  return NextResponse.json(
    { error: traducirErrorPlan(error), codigo },
    { status: codigo === "FUNCION_NO_INCLUIDA" ? 403 : 402 }
  );
}


import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { resolverLiga } from "@/lib/liga-api";
import { traerTodo } from "@/lib/paginar";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const parametros = new URL(request.url).searchParams;
    const ligaRes = await resolverLiga(parametros.get("liga"));
    if (ligaRes.respuesta) return ligaRes.respuesta;

    // ?activos=1 devuelve solo jugadores activos.
    const soloActivos = parametros.get("activos") === "1";

    const { data, error } = await traerTodo((desde, hasta) => {
      let consulta = supabase
        .from("jugadores")
        .select("id, nombre, foto")
        .eq("liga_id", ligaRes.liga.id);
      if (soloActivos) consulta = consulta.eq("activo", true);
      return consulta
        .order("nombre")
        .order("id")
        .range(desde, hasta);
    });

    if (error) {
      console.error("Error al cargar jugadores:", error);

      return NextResponse.json(
        { error: "No se pudieron cargar los jugadores." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      jugadores: data ?? [],
    });
  } catch (error) {
    console.error("Error en la ruta de jugadores:", error);

    return NextResponse.json(
      { error: "Ocurrió un error al consultar los jugadores." },
      { status: 500 }
    );
  }
}

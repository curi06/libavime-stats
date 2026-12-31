import { supabase } from "@/lib/supabase";
import { traerTodo } from "@/lib/paginar";

// Protección del historial en el panel. Los partidos y jugadores se relacionan
// con su equipo por NOMBRE, y borrar a un jugador borra sus estadísticas en
// cascada: antes de renombrar o eliminar hay que saber si ya hay historial.
// Si la consulta falla se lanza el error: ante la duda, no se cambia nada.

const normalizar = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();

/** Partidos (de cualquier temporada) en los que aparece el equipo. */
export async function contarPartidosDeEquipo(ligaId: string, nombre: string): Promise<number> {
  const { data, error } = await traerTodo((desde, hasta) => supabase
    .from("partidos")
    .select("id, equipo_local, equipo_visitante")
    .eq("liga_id", ligaId)
    .order("id")
    .range(desde, hasta));
  if (error) throw error;

  const buscado = normalizar(nombre);
  return (data ?? []).filter(
    (p: { equipo_local: string | null; equipo_visitante: string | null }) =>
      normalizar(p.equipo_local) === buscado || normalizar(p.equipo_visitante) === buscado
  ).length;
}

/** Jugadores asignados al equipo (activos e inactivos). */
export async function idsJugadoresDeEquipo(ligaId: string, nombre: string): Promise<number[]> {
  const { data, error } = await traerTodo((desde, hasta) => supabase
    .from("jugadores")
    .select("id, equipo")
    .eq("liga_id", ligaId)
    .order("id")
    .range(desde, hasta));
  if (error) throw error;

  const buscado = normalizar(nombre);
  return (data ?? [])
    .filter((j: { equipo: string | null }) => normalizar(j.equipo) === buscado)
    .map((j: { id: number }) => j.id);
}

/** Partidos en los que el jugador tiene una fila de estadísticas. */
export async function contarPartidosDeJugador(ligaId: string, jugadorId: string | number): Promise<number> {
  const { count, error } = await supabase
    .from("estadisticas_partido")
    .select("id", { count: "exact", head: true })
    .eq("liga_id", ligaId)
    .eq("jugador_id", jugadorId);
  if (error) throw error;
  if (count === null) throw new Error("No se pudo contar el historial del jugador.");
  return count;
}

export const textoPartidos = (n: number) => `${n} ${n === 1 ? "partido" : "partidos"}`;

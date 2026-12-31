import { supabase } from "@/lib/supabase";
import { traerTodo } from "@/lib/paginar";

/**
 * Equipo de cada jugador en una temporada ANTERIOR.
 *
 * `jugadores.equipo` es el equipo actual: tras un draft ya no sirve para las
 * plantillas y tablas de temporadas pasadas. En esas se usa el equipo del
 * último partido de la temporada en el que el jugador tiene registro.
 * En la temporada activa se sigue usando el equipo actual.
 */
type Registro = { jugador_id: number | null; partido_id: number | null; equipo?: string | null };
type PartidoConFecha = { id: number; fecha?: string | null };

/** Jugador → equipo. "" si tiene registros pero ninguno dice el equipo. */
export type EquiposTemporada = Map<number, string>;

export function equiposDeTemporada(registros: Registro[], partidos: PartidoConFecha[]): EquiposTemporada {
  const fechas = new Map(partidos.map((p) => [Number(p.id), String(p.fecha ?? "")]));
  const fechaDe = (r: Registro) => fechas.get(Number(r.partido_id)) ?? "";
  const equipos: EquiposTemporada = new Map();
  [...registros]
    .sort((a, b) => fechaDe(a).localeCompare(fechaDe(b)) || Number(a.partido_id) - Number(b.partido_id))
    .forEach((r) => {
      const id = Number(r.jugador_id);
      equipos.set(id, r.equipo?.trim() || equipos.get(id) || "");
    });
  return equipos;
}

/**
 * Jugadores tal como estaban en la temporada: solo quienes tienen registros en
 * ella, con su equipo de entonces y aunque hoy estén inactivos. Sin equipos
 * (temporada activa o todavía sin registros) devuelve la lista actual.
 */
export function plantillaDeTemporada<J extends { id: number | string; equipo?: string | null }>(
  jugadores: J[],
  equipos: EquiposTemporada | null
): J[] {
  if (!equipos?.size) return jugadores;
  return jugadores
    .filter((j) => equipos.has(Number(j.id)))
    .map((j) => ({ ...j, equipo: equipos.get(Number(j.id)) || j.equipo, activo: true }));
}

/** Consulta los registros de la temporada y devuelve el equipo de cada jugador. */
export async function cargarEquiposDeTemporada(
  ligaId: string,
  temporadaId: number
): Promise<{ equipos: EquiposTemporada | null; error: unknown }> {
  const [registros, partidos] = await Promise.all([
    traerTodo((desde, hasta) => supabase
      .from("estadisticas_partido")
      .select("jugador_id, partido_id, equipo")
      .eq("liga_id", ligaId)
      .eq("temporada_id", temporadaId)
      .order("id").range(desde, hasta)),
    traerTodo((desde, hasta) => supabase
      .from("partidos")
      .select("id, fecha")
      .eq("liga_id", ligaId)
      .eq("temporada_id", temporadaId)
      .order("id").range(desde, hasta)),
  ]);
  const error = registros.error ?? partidos.error;
  if (error) return { equipos: null, error };
  return { equipos: equiposDeTemporada(registros.data ?? [], partidos.data ?? []), error: null };
}

/**
 * Equipo con el que un jugador jugó un partido.
 *
 * `estadisticas_partido.equipo` guarda el equipo de ESE partido (migración
 * 028). `jugadores.equipo` es el equipo ACTUAL: cambia con un traspaso, así que
 * no sirve para box scores, marcadores ni destacados de partidos anteriores.
 */
type ConEquipo = { equipo?: string | null };

export function normalizarNombreEquipo(nombre: string | null | undefined) {
  return (nombre ?? "").trim().toLowerCase();
}

/** Equipo del partido; si el registro no lo tiene (o no hay registro), el actual. */
export function equipoDelPartido(
  registro: ConEquipo | null | undefined,
  equipoActual: string | null | undefined
): string {
  return registro?.equipo?.trim() || equipoActual?.trim() || "";
}

/** ¿El registro (o, sin registro, el jugador) corresponde a este equipo? */
export function jugoConEquipo(
  registro: ConEquipo | null | undefined,
  equipoActual: string | null | undefined,
  nombreEquipo: string | null | undefined
) {
  const equipo = normalizarNombreEquipo(equipoDelPartido(registro, equipoActual));
  return equipo !== "" && equipo === normalizarNombreEquipo(nombreEquipo);
}

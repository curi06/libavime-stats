/**
 * Filas de las tablas de Supabase tal como están en el esquema final
 * (migraciones 001 + 002 + 006). Para consultas que piden columnas concretas,
 * usa `Pick<…BD, "col1" | "col2">`; para `select("*")`, la fila completa.
 *
 * Notas del esquema:
 * - `partidos.fecha` y `partidos.hora` son TEXT (no date).
 * - `estado` y `fase` son texto libre en la base de datos; los valores
 *   habituales se listan como ayuda, pero se tipan como string.
 */

export type AdminTemporadaBD = {
  id: number;
  nombre: string;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  activa: boolean;
  created_at: string;
  liga_id: string;
};

export type EquipoBD = {
  id: number;
  created_at: string;
  nombre: string | null;
  slug: string | null;
  logo: string | null;
  color: string | null;
  color_principal: string | null;
  color_secundario: string | null;
  ganados: number | null;
  perdidos: number | null;
  liga_id: string;
};

export type JugadorBD = {
  id: number;
  created_at: string;
  nombre: string | null;
  slug: string | null;
  posicion: string | null;
  equipo: string | null;
  foto: string | null;
  numero: number | null;
  ppg: number | null;
  rpg: number | null;
  apg: number | null;
  liga_id: string;
};

/** Valores habituales de `partidos.fase` (texto libre en BD). */
export type FasePartido = "serie_regular" | "finales";

export type PartidoBD = {
  id: number;
  created_at: string;
  equipo_local: string | null;
  equipo_visitante: string | null;
  fecha: string | null;
  hora: string | null;
  cancha: string | null;
  estado: string | null;
  puntos_local: number | null;
  puntos_visitante: number | null;
  temporada_id: number;
  fase: string;
  liga_id: string;
};

/** Valores habituales de `estadisticas_partido.estado` (texto libre en BD). */
export type EstadoJugadorPartido = "jugó" | "no_jugo" | "lesionado";

export type EstadisticaPartidoBD = {
  id: number;
  partido_id: number;
  jugador_id: number;
  puntos: number;
  asistencias: number;
  rebotes: number;
  faltas: number;
  flagrantes: number;
  tiros_encestados: number;
  tiros_fallados: number;
  estado: string;
  created_at: string;
  temporada_id: number;
  liga_id: string;
};

export type DisenoBD = {
  id: string;
  titulo: string;
  tipo: string;
  archivo: string;
  url: string;
  publicado: boolean;
  creado_en: string;
  jugador: string | null;
  categoria: string | null;
  jornada: string | null;
  liga_id: string;
};

/** Vista `estadisticas_jugadores` (promedios por jugador y temporada). */
export type EstadisticaJugadorVistaBD = {
  jugador_id: number;
  ppg: number | null;
  rpg: number | null;
  apg: number | null;
  partidos_jugados: number;
  liga_id: string;
  temporada_id: number;
};

import {
  Bus,
  CalendarDays,
  Flag,
  Handshake,
  PartyPopper,
  Plane,
  Play,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import type { ActividadLigaBD } from "@/lib/tipos-db";

export type TipoActividad = ActividadLigaBD["tipo"];

export const TIPOS_ACTIVIDAD: Record<TipoActividad, { etiqueta: string; icono: LucideIcon; titulo: string }> = {
  aniversario: { etiqueta: "Aniversario", icono: PartyPopper, titulo: "Aniversario de la liga" },
  inauguracion: { etiqueta: "Inauguración", icono: Flag, titulo: "Inauguración del torneo" },
  inicio_torneo: { etiqueta: "Inicio del torneo", icono: Play, titulo: "Inicio del torneo" },
  fin_torneo: { etiqueta: "Final del torneo", icono: Trophy, titulo: "Final del torneo" },
  viaje_nacional: { etiqueta: "Viaje nacional", icono: Bus, titulo: "Viaje familiar nacional" },
  viaje_internacional: { etiqueta: "Viaje internacional", icono: Plane, titulo: "Viaje internacional" },
  amistoso: { etiqueta: "Partido amistoso", icono: Handshake, titulo: "Partido amistoso" },
  otro: { etiqueta: "Otra actividad", icono: CalendarDays, titulo: "Actividad" },
};

export const ORDEN_TIPOS_ACTIVIDAD = Object.keys(TIPOS_ACTIVIDAD) as TipoActividad[];

export const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

function partes(fecha: string) {
  const [a, m, d] = fecha.slice(0, 10).split("-").map(Number);
  return { a, m, d };
}

export const DIAS_SEMANA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** Día de la semana de una fecha "AAAA-MM-DD" (sin desfase de zona horaria). */
function diaSemana(a: number, m: number, d: number) {
  return DIAS_SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
}

/**
 * Fecha con el día de la semana: "Sábado 13 de mayo" o, si abarca varios días,
 * "Viernes 5 al miércoles 10 de agosto" (con ambos meses si cambian y con el
 * año solo si cambia de año; la página ya muestra el año elegido).
 */
export function rangoFechas(inicio: string, fin?: string | null) {
  const i = partes(inicio);
  if (!i.a || !i.m || !i.d) return "";
  const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const di = diaSemana(i.a, i.m, i.d);
  if (!fin || fin.slice(0, 10) === inicio.slice(0, 10)) return mayuscula(`${di} ${i.d} de ${MESES[i.m - 1]}`);
  const f = partes(fin);
  if (!f.a || !f.m || !f.d) return mayuscula(`${di} ${i.d} de ${MESES[i.m - 1]}`);
  const df = diaSemana(f.a, f.m, f.d);
  if (f.a === i.a && f.m === i.m) return mayuscula(`${di} ${i.d} al ${df} ${f.d} de ${MESES[i.m - 1]}`);
  if (f.a === i.a) return mayuscula(`${di} ${i.d} de ${MESES[i.m - 1]} al ${df} ${f.d} de ${MESES[f.m - 1]}`);
  return mayuscula(`${di} ${i.d} de ${MESES[i.m - 1]} de ${i.a} al ${df} ${f.d} de ${MESES[f.m - 1]} de ${f.a}`);
}

/** "HH:MM:SS" -> "HH:MM". */
export function horaCorta(hora: string | null | undefined) {
  return hora ? hora.slice(0, 5) : "";
}

/** Año de la fecha de inicio. */
export function anioDe(fecha: string) {
  return partes(fecha).a;
}

/** Agrupa por mes de inicio (0 = enero). Solo devuelve los meses que tienen actividades. */
export function agruparPorMes<T extends { fecha_inicio: string }>(actividades: T[]) {
  const grupos = new Map<number, T[]>();
  for (const a of actividades) {
    const m = partes(a.fecha_inicio).m - 1;
    grupos.set(m, [...(grupos.get(m) ?? []), a]);
  }
  return [...grupos.entries()]
    .sort((x, y) => x[0] - y[0])
    .map(([mes, items]) => ({
      mes,
      nombre: MESES[mes],
      items: items.sort((x, y) => x.fecha_inicio.localeCompare(y.fecha_inicio)),
    }));
}

/** Fecha de hoy "aaaa-mm-dd" en hora local. */
export function hoyISO() {
  const h = new Date();
  return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, "0")}-${String(h.getDate()).padStart(2, "0")}`;
}

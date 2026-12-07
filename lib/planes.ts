import type { EstadoSuscripcion } from "@/lib/tipos-db";

export const CODIGOS_PLAN = ["free_trial", "basico", "liga", "liga_pro"] as const;

export const NOMBRE_FUNCION: Record<string, string> = {
  pdf_basico: "PDF de estadísticas",
  estadisticas_avanzadas: "Tiros, porcentajes y faltas",
  instagram: "Editor de Instagram y galería",
  entrenadores: "Entrenadores",
  tesoreria: "Tesorería",
  dominio_propio: "Dominio propio (próximamente)",
};

export const nombreFuncion = (f: string) => NOMBRE_FUNCION[f] ?? f;

export const ETIQUETA_ESTADO: Record<EstadoSuscripcion, string> = {
  prueba: "Prueba",
  activa: "Activa",
  gracia: "En gracia",
  solo_lectura: "Solo lectura",
  cortesia: "Cortesía",
};

export const COLOR_ESTADO: Record<EstadoSuscripcion, string> = {
  prueba: "bg-blue-100 text-blue-800",
  activa: "bg-green-100 text-green-800",
  gracia: "bg-amber-100 text-amber-800",
  solo_lectura: "bg-red-100 text-red-800",
  cortesia: "bg-purple-100 text-purple-800",
};

/** El valor guardado del rol sigue siendo "Planilla"; en pantalla se llama "Anotador". */
export const nombreRol = (rol: string) => (rol === "Planilla" ? "Anotador" : rol);

/** "RD$ 1,500" (separador de miles). */
export function formatoPrecio(valor: number | null | undefined) {
  if (valor == null) return "—";
  return `RD$ ${Number(valor).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

/** "2027-01-06" → "6 de enero de 2027" (sin desfase de zona horaria). */
export function formatoFecha(fecha: string | null | undefined) {
  if (!fecha) return "—";
  const [a, m, d] = fecha.slice(0, 10).split("-").map(Number);
  if (!a || !m || !d) return "—";
  return new Date(Date.UTC(a, m - 1, d)).toLocaleDateString("es-DO", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });
}

/** Días entre dos fechas "aaaa-mm-dd" (hasta - desde). */
export function diasEntre(desde: string, hasta: string) {
  const t = (f: string) => {
    const [a, m, d] = f.slice(0, 10).split("-").map(Number);
    return Date.UTC(a, m - 1, d);
  };
  return Math.round((t(hasta) - t(desde)) / 86_400_000);
}

/** "Ilimitado" cuando el máximo es null. */
export const textoLimite = (max: number | null | undefined) => (max == null ? "Ilimitado" : String(max));

/** 2048 → "2 GB"; 250 → "250 MB". */
export function formatoMB(mb: number): string {
  return mb >= 1024 && mb % 1024 === 0 ? `${mb / 1024} GB` : `${mb} MB`;
}

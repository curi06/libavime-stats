// Tipos y utilidades de la liga activa (sirven en servidor y navegador).
import { subdominiosActivos } from "./dominio";

/**
 * Liga que se muestra en la portada del dominio ("/") y a la que se
 * redirigen las direcciones antiguas sin liga (/estadisticas…).
 * NEXT_PUBLIC_LIGA_PRINCIPAL=ninguna → la portada es la presentación de
 * 5Pro Sport (para cuando la plataforma tenga dominio propio).
 */
const ligaPrincipalConfigurada = process.env.NEXT_PUBLIC_LIGA_PRINCIPAL?.trim();
export const LIGA_PRINCIPAL =
  ligaPrincipalConfigurada === "ninguna" ? "" : ligaPrincipalConfigurada || "libavime";

/**
 * Liga fundadora (LIBAVIME). Conserva comportamientos históricos que no
 * dependen de la portada: la clave antigua de encuadres, sus fotos
 * recortadas, el respaldo por correo de su administradora y la protección
 * contra suspensiones accidentales.
 */
export const LIGA_HISTORICA = "libavime";

// ---------------------------------------------------------------------
// Color de cada equipo
// ---------------------------------------------------------------------
const NOMBRES_DE_COLOR: Record<string, string> = {
  azul: "#2563eb", "azul marino": "#1e3a8a", celeste: "#0ea5e9", "azul claro": "#0ea5e9",
  rojo: "#dc2626", vino: "#7f1d1d", verde: "#16a34a", "verde claro": "#22c55e",
  morado: "#7c3aed", violeta: "#7c3aed", purpura: "#7c3aed", lila: "#a78bfa",
  amarillo: "#facc15", dorado: "#ca8a04", oro: "#ca8a04", naranja: "#ea580c", anaranjado: "#ea580c",
  negro: "#111827", gris: "#6b7280", plateado: "#9ca3af", blanco: "#e5e7eb",
  rosado: "#db2777", rosa: "#db2777", fucsia: "#c026d3", turquesa: "#0d9488", marron: "#78350f", cafe: "#78350f",
};
/** Paleta para equipos sin color: así nunca salen todos iguales. */
const PALETA_EQUIPOS = ["#2563eb", "#dc2626", "#16a34a", "#7c3aed", "#ea580c", "#0891b2", "#ca8a04", "#db2777", "#4f46e5", "#0d9488"];

const esHex = (v: string | null | undefined): v is string => !!v && /^#[0-9a-f]{6}$/i.test(v.trim());

/**
 * Color (hex) de un equipo: el elegido en el panel; si escribieron un nombre
 * ("Azul") se traduce; si no hay ninguno, uno fijo de la paleta según el nombre.
 */
export function colorDeEquipo(equipo: { nombre: string; color?: string | null; color_principal?: string | null }) {
  if (esHex(equipo.color)) return equipo.color!.trim().toLowerCase();
  if (esHex(equipo.color_principal)) return equipo.color_principal!.trim().toLowerCase();
  const nombreColor = (equipo.color_principal ?? equipo.color ?? "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  if (NOMBRES_DE_COLOR[nombreColor]) return NOMBRES_DE_COLOR[nombreColor];
  let h = 0;
  for (const c of equipo.nombre) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETA_EQUIPOS[h % PALETA_EQUIPOS.length];
}

function mezclar(hex: string, con: string, cuanto: number) {
  const a = hex.slice(1).match(/../g)!.map((x) => parseInt(x, 16));
  const b = con.slice(1).match(/../g)!.map((x) => parseInt(x, 16));
  return "#" + a.map((v, i) => Math.round(v + (b[i] - v) * cuanto).toString(16).padStart(2, "0")).join("");
}

/** ¿Es un color claro (texto oscuro encima)? */
export function colorClaro(hex: string) {
  const [r, g, b] = hex.slice(1).match(/../g)!.map((x) => parseInt(x, 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45;
}

/** Estilos en línea a partir del color del equipo (para ligas nuevas). */
export function estiloDeEquipo(hex: string) {
  const claro = colorClaro(hex);
  return {
    color: hex,
    oscuro: mezclar(hex, "#000000", 0.55),
    suave: mezclar(hex, "#ffffff", 0.85),
    borde: mezclar(hex, "#ffffff", 0.35),
    texto: claro ? "#0f172a" : "#ffffff",
    degradado: `linear-gradient(135deg, ${mezclar(hex, "#ffffff", 0.1)}, ${hex} 45%, ${mezclar(hex, "#000000", 0.55)})`,
  };
}

/** Quién aparece como autor en pies de página y diseños: Emmi en LIBAVIME, la plataforma en las demás. */
export function autorLiga(slug: string) {
  return slug === LIGA_HISTORICA ? "Emmi De La Cruz" : "5Pro Sport";
}

// Secciones de cada liga. Las direcciones antiguas sin liga (por ejemplo
// /estadisticas) se redirigen a la liga principal.
export const SECCIONES_LIGA = [
  "admin",
  "calendario",
  "clasificacion",
  "equipos",
  "estadisticas",
  "jugadores",
  "mvp",
  "partidos",
  "planilla",
  "resultados",
] as const;

export type ConfiguracionLiga = {
  temporada?: string;
  campeon_defensor?: { equipo: string; temporada: string };
  inauguracion?: { fecha: string; lugar?: string };
  inicio_temporada?: string;
  redes?: { instagram?: string; youtube?: string };
  /** Logo cuadrado y recortado para la imagen al compartir (opcional). */
  logo_compartir?: string;
  /** Logos de los patrocinadores (URL públicas, hasta 3) para los carteles de premios. */
  patrocinadores?: string[];
};

export type Liga = {
  id: string;
  slug: string;
  nombre: string;
  nombre_corto: string | null;
  descripcion: string | null;
  ciudad: string | null;
  logo_url: string | null;
  banner_url: string | null;
  color_primario: string;
  color_secundario: string;
  estado: "pendiente" | "activa" | "suspendida";
  configuracion: ConfiguracionLiga;
};

export type EquipoLiga = {
  id: number;
  nombre: string;
  slug: string;
  logo: string;
  color: string | null;
  color_principal: string | null;
  color_secundario: string | null;
  /** false = equipo inactivo (conserva su historial; no ocupa cupo del plan). */
  activo?: boolean;
};

export const LOGO_POR_DEFECTO = "/logos/quinteto-pro.svg";

export const nombreCortoLiga = (liga: Pick<Liga, "nombre" | "nombre_corto">) =>
  liga.nombre_corto?.trim() || liga.nombre;

/** Nombre de la temporada en curso ("2026"). */
export const temporadaLiga = (liga: Pick<Liga, "configuracion">) =>
  liga.configuracion?.temporada?.trim() || String(new Date().getFullYear());

export const logoLiga = (liga: Pick<Liga, "logo_url">) =>
  liga.logo_url?.trim() || LOGO_POR_DEFECTO;

/**
 * "/estadisticas" → "/liga-x/estadisticas"; "/" → "/liga-x".
 * Si se indica una temporada (distinta de la activa), se conserva en el
 * enlace como ?temporada=<id>.
 * Con subdominios activos la ruta es relativa al subdominio de la liga
 * (sin el prefijo /slug); para cruzar de liga se usa urlLiga (lib/dominio.ts).
 */
export function rutaLiga(slug: string, ruta = "/", temporada?: number | null) {
  const limpia = ruta.startsWith("/") ? ruta : `/${ruta}`;
  const base = subdominiosActivos() ? limpia : limpia === "/" ? `/${slug}` : `/${slug}${limpia}`;
  if (!temporada) return base;
  const [camino, hash = ""] = base.split("#");
  const separador = camino.includes("?") ? "&" : "?";
  return `${camino}${separador}temporada=${temporada}${hash ? `#${hash}` : ""}`;
}

export type TemporadaLiga = {
  id: number;
  nombre: string;
  activa: boolean;
  fecha_inicio: string | null;
};

/** Temporada activa (o la más reciente si ninguna está marcada). */
export function temporadaActivaDe(temporadas: TemporadaLiga[]) {
  return temporadas.find((t) => t.activa) ?? temporadas[0] ?? null;
}

/** Temporada pedida en ?temporada=, si es de esta liga; si no, la activa. */
export function resolverTemporada(temporadas: TemporadaLiga[], parametro: unknown) {
  const id = Number(Array.isArray(parametro) ? parametro[0] : parametro);
  return temporadas.find((t) => t.id === id) ?? temporadaActivaDe(temporadas);
}

/**
 * ¿Es una temporada anterior a la activa? Una futura (creada pero sin activar)
 * no lo es: ahí todavía vale el equipo actual de cada jugador.
 */
export function esTemporadaAnterior(temporadas: TemporadaLiga[], id: number | null | undefined) {
  const activa = temporadaActivaDe(temporadas);
  const temporada = temporadas.find((t) => t.id === id);
  if (!activa || !temporada || temporada.id === activa.id) return false;
  if (temporada.fecha_inicio && activa.fecha_inicio && temporada.fecha_inicio !== activa.fecha_inicio) {
    return temporada.fecha_inicio < activa.fecha_inicio;
  }
  return temporada.id < activa.id;
}

/** Id de temporada para filtrar consultas (-1 si la liga no tiene: no muestra nada). */
export const idTemporada = (t: TemporadaLiga | null) => t?.id ?? -1;

/** Normaliza la ruta de un logo guardado en la base de datos. */
export function rutaLogo(logo: string | null | undefined, respaldo = LOGO_POR_DEFECTO) {
  const valor = String(logo ?? "").trim();
  if (!valor) return respaldo;
  if (valor.startsWith("/") || valor.startsWith("http")) return valor;
  return `/logos/${valor}`;
}

export const columnasLiga =
  "id, slug, nombre, nombre_corto, descripcion, ciudad, logo_url, banner_url, color_primario, color_secundario, estado, configuracion";

export const columnasEquipo =
  "id, nombre, slug, logo, color, color_principal, color_secundario, activo";

export function normalizarEquipos(filas: Partial<EquipoLiga>[] | null, liga: Liga): EquipoLiga[] {
  return (filas ?? [])
    .filter((e) => e.nombre)
    .map((e) => ({
      id: Number(e.id),
      nombre: String(e.nombre).trim(),
      slug: String(e.slug ?? e.nombre).trim().toLowerCase().replace(/\s+/g, "-"),
      logo: rutaLogo(e.logo, logoLiga(liga)),
      color: e.color ?? null,
      color_principal: e.color_principal ?? null,
      color_secundario: e.color_secundario ?? null,
      activo: e.activo !== false,
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}

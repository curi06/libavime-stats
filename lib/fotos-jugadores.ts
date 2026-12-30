// Fotos recortadas (sin fondo) de los jugadores de LIBAVIME, guardadas en
// public/backgrounds/jugadores en WebP de 1600 px de ancho como máximo.
// Solo valen para LIBAVIME: en otras ligas los diseños usan la foto que el
// administrador sube al perfil del jugador.
// Los originales sin reducir están fuera del proyecto:
// ~/Respaldos/5pro-sport/fotos-jugadores-originales-2026-12-30
import type { CSSProperties } from "react";
import { LIGA_HISTORICA } from "./liga";

const FOTOS_LIBAVIME: Record<string, string> = {
  "albert heredia": "Albert heredia_noBackground.webp",
  "alvaro ruiz": "Alvaro ruiz_noBackground.webp",
  "aris mendez": "Aris mendez_noBackground.webp",
  "carlos dotel": "Carlos dotel_noBackground.webp",
  "cesar jimenez": "Cesar jimenez_noBackground.webp",
  "cristian lorenzo": "Cristian lorenzo_noBackground.webp",
  "cristina lorenzo": "Cristina lorenzo_noBackground.webp",
  "eddy minaya": "Eddy minaya_noBackground.webp",
  "edric rosario": "Edric rosario_noBackground.webp",
  "edrick rosario": "Edrick rosario_noBackground.webp",
  "edward sanchez": "Edward sanchez_noBackground.webp",
  "elias de jesus": "Elias de jesus_noBackground.webp",
  "elias martinez": "Elias martinez_noBackground.webp",
  "eliceo de jesus": "Eliceo de jesus_noBackground.webp",
  "eliceo martinez": "Eliceo martinez_noBackground.webp",
  "emmi de la cruz": "Emmi de la cruz_noBackground.webp",
  "engel ramirez": "Engel ramirez_noBackground.webp",
  "engels ramirez": "Engels ramirez_noBackground.webp",
  "enmanuel hernandez": "Enmanuel hernandez_noBackground.webp",
  "fabio baez": "Fabio baez_noBackground.webp",
  "felix santiago": "Felix santiago_noBackground.webp",
  "fernando valenzuela": "Fernando valenzuela_noBackground.webp",
  "francisco damian": "Francisco damian_noBackground.webp",
  "frank albert": "Frank albert_noBackground.webp",
  "gabriel matos": "Gabriel matos_noBackground.webp",
  "gregory valdez": "Gregory Valdez_noBackground.webp",
  "hender martinez": "Hender martinez_noBackground.webp",
  "jacob santana": "Jacob santana_noBackground.webp",
  "jhomar perez": "Jhomar perez_noBackground.webp",
  "jhonny sepulveda": "Jhonny sepulveda_noBackground.webp",
  "johnny sepulveda": "Johnny sepulveda_noBackground.webp",
  "jose luis": "Jose luis_noBackground.webp",
  "juan mendez": "Juan mendez_noBackground.webp",
  "julio rincon": "Julio rincon_noBackground.webp",
  "manuel severino": "Manuel Severino_noBackground.webp",
  "misael medrano": "Misael Medrano_noBackground.webp",
  "moises nunez": "moises nunez_noBackground.webp",
  "omar minaya": "Omar minaya_noBackground.webp",
  "pedro martinez": "Pedro martinez_noBackground.webp",
  "rey fernandez": "Rey fernandez_noBackground.webp",
  "ricardo rodriguez": "Ricardo rodriguez_noBackground.webp",
  "ricki mendez": "Ricki mendez_noBackground.webp",
  "ricky guzman": "Ricky guzman_noBackground.webp",
  "ricky mendez": "Ricky mendez_noBackground.webp",
  "vicente valenzuela": "Vicente valenzuela_noBackground.webp",
  "victor leonardo": "Victor leonardo_noBackground.webp",
  "victor manuel": "Victor manuel_noBackground.webp",
  "welmert de los santos": "Welmert de los santos_noBackground.webp",
  "wilmer pacheco": "Wilmer pacheco_noBackground.webp",
  "diomedes del villar": "diomedes del villar_noBackground.webp",
  "diraeli de los santos": "diraeli de los santos_noBackground.webp",
  "disraeli de los santos": "disraeli de los santos_noBackground.webp",
  "manuel heredia": "manuel heredia_noBackground.webp",
};

/** Nombre normalizado: sin tildes, en minúsculas y con espacios simples. */
export function normalizarNombreJugador(nombre: string) {
  return nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

/** Ruta de la foto recortada de un jugador de LIBAVIME; "" si no tiene o si es otra liga. */
export function fotoRecortadaLibavime(nombreJugador: string, slugLiga: string): string {
  if (slugLiga !== LIGA_HISTORICA) return "";
  const nombre = normalizarNombreJugador(nombreJugador);
  const archivo = FOTOS_LIBAVIME[nombre];
  if (archivo) return `/backgrounds/jugadores/${encodeURIComponent(archivo)}`;
  if (nombre === "alvaro ruiz") return "/backgrounds/alvaro-recortado.webp";
  return "";
}

/** Foto subida al perfil, solo si es una dirección válida (local o http/https). */
export function fotoSubidaValida(foto?: string | null): string {
  if (!foto) return "";
  const valor = foto.trim();
  return valor.startsWith("/") || valor.startsWith("https://") || valor.startsWith("http://") ? valor : "";
}

/** Foto para los diseños: el recorte de LIBAVIME si existe; si no, la foto subida al perfil. */
export function fotoJugadorDiseno(jugador: { nombre: string; foto?: string | null }, slugLiga: string): string {
  return fotoRecortadaLibavime(jugador.nombre, slugLiga) || fotoSubidaValida(jugador.foto);
}

/** ¿Es un recorte de LIBAVIME (figura de cuerpo entero con margen transparente)? */
export const esFotoRecortada = (ruta: string) => ruta.startsWith("/backgrounds/");

/**
 * Medidas de cada recorte (fracciones de la imagen), para encuadrar por la
 * cabeza: proporcion = alto/ancho; arriba = dónde empieza la figura;
 * centro = centro horizontal de la figura; ancho = ancho de la figura.
 * Medidas con ImageMagick sobre el canal de transparencia (2026-12-30).
 */
export type MedidaRecorte = { proporcion: number; arriba: number; centro: number; ancho: number };

const MEDIDAS_RECORTES: Record<string, MedidaRecorte> = {
  "Albert heredia_noBackground.webp": { proporcion: 1.7775, arriba: 0.2152, centro: 0.4469, ancho: 0.3325 },
  "Alvaro ruiz_noBackground.webp": { proporcion: 1.7775, arriba: 0.2454, centro: 0.5231, ancho: 0.4150 },
  "Aris mendez_noBackground.webp": { proporcion: 1.7775, arriba: 0.3031, centro: 0.4662, ancho: 0.3162 },
  "Carlos dotel_noBackground.webp": { proporcion: 1.7775, arriba: 0.2918, centro: 0.5059, ancho: 0.2831 },
  "Cesar jimenez_noBackground.webp": { proporcion: 1.7775, arriba: 0.2454, centro: 0.4750, ancho: 0.3725 },
  "Cristian lorenzo_noBackground.webp": { proporcion: 1.7775, arriba: 0.2257, centro: 0.4759, ancho: 0.3669 },
  "Cristina lorenzo_noBackground.webp": { proporcion: 1.7775, arriba: 0.2257, centro: 0.4759, ancho: 0.3669 },
  "Eddy minaya_noBackground.webp": { proporcion: 1.7775, arriba: 0.2479, centro: 0.5272, ancho: 0.4006 },
  "Edric rosario_noBackground.webp": { proporcion: 1.7775, arriba: 0.2852, centro: 0.4359, ancho: 0.3269 },
  "Edrick rosario_noBackground.webp": { proporcion: 1.7775, arriba: 0.2852, centro: 0.4359, ancho: 0.3269 },
  "Edward sanchez_noBackground.webp": { proporcion: 1.7775, arriba: 0.3284, centro: 0.5297, ancho: 0.3044 },
  "Elias de jesus_noBackground.webp": { proporcion: 1.7775, arriba: 0.2373, centro: 0.4819, ancho: 0.3237 },
  "Elias martinez_noBackground.webp": { proporcion: 1.7775, arriba: 0.2373, centro: 0.4819, ancho: 0.3237 },
  "Eliceo de jesus_noBackground.webp": { proporcion: 1.7775, arriba: 0.2757, centro: 0.6422, ancho: 0.6581 },
  "Eliceo martinez_noBackground.webp": { proporcion: 1.7775, arriba: 0.2757, centro: 0.6422, ancho: 0.6581 },
  "Emmi de la cruz_noBackground.webp": { proporcion: 1.7775, arriba: 0.3168, centro: 0.4875, ancho: 0.3262 },
  "Engel ramirez_noBackground.webp": { proporcion: 1.7775, arriba: 0.2925, centro: 0.5206, ancho: 0.3563 },
  "Engels ramirez_noBackground.webp": { proporcion: 1.7775, arriba: 0.2925, centro: 0.5206, ancho: 0.3563 },
  "Enmanuel hernandez_noBackground.webp": { proporcion: 1.7775, arriba: 0.3063, centro: 0.5334, ancho: 0.3581 },
  "Fabio baez_noBackground.webp": { proporcion: 1.7775, arriba: 0.2236, centro: 0.4581, ancho: 0.4025 },
  "Felix santiago_noBackground.webp": { proporcion: 1.7775, arriba: 0.2975, centro: 0.5034, ancho: 0.3844 },
  "Fernando valenzuela_noBackground.webp": { proporcion: 1.7775, arriba: 0.3027, centro: 0.4947, ancho: 0.4081 },
  "Francisco damian_noBackground.webp": { proporcion: 1.7775, arriba: 0.2813, centro: 0.5050, ancho: 0.3750 },
  "Frank albert_noBackground.webp": { proporcion: 1.3364, arriba: 0.2607, centro: 0.5032, ancho: 0.3189 },
  "Gabriel matos_noBackground.webp": { proporcion: 1.7775, arriba: 0.2985, centro: 0.4584, ancho: 0.3631 },
  "Gregory Valdez_noBackground.webp": { proporcion: 1.7775, arriba: 0.3509, centro: 0.3947, ancho: 0.6706 },
  "Hender martinez_noBackground.webp": { proporcion: 1.7775, arriba: 0.2802, centro: 0.4734, ancho: 0.3656 },
  "Jacob santana_noBackground.webp": { proporcion: 1.7775, arriba: 0.3231, centro: 0.5116, ancho: 0.3219 },
  "Jhomar perez_noBackground.webp": { proporcion: 1.7768, arriba: 0.1274, centro: 0.5058, ancho: 0.4612 },
  "Jhonny sepulveda_noBackground.webp": { proporcion: 1.7775, arriba: 0.1561, centro: 0.5234, ancho: 0.4469 },
  "Johnny sepulveda_noBackground.webp": { proporcion: 1.7775, arriba: 0.1561, centro: 0.5234, ancho: 0.4469 },
  "Jose luis_noBackground.webp": { proporcion: 1.7775, arriba: 0.2996, centro: 0.4525, ancho: 0.3575 },
  "Juan mendez_noBackground.webp": { proporcion: 1.7775, arriba: 0.2904, centro: 0.4719, ancho: 0.4025 },
  "Julio rincon_noBackground.webp": { proporcion: 1.7775, arriba: 0.1867, centro: 0.4816, ancho: 0.3556 },
  "Manuel Severino_noBackground.webp": { proporcion: 1.7775, arriba: 0.1969, centro: 0.4562, ancho: 0.4238 },
  "Misael Medrano_noBackground.webp": { proporcion: 1.7775, arriba: 0.2831, centro: 0.4578, ancho: 0.3531 },
  "Omar minaya_noBackground.webp": { proporcion: 1.7775, arriba: 0.1582, centro: 0.5022, ancho: 0.5194 },
  "Pedro martinez_noBackground.webp": { proporcion: 1.7775, arriba: 0.2131, centro: 0.4644, ancho: 0.4475 },
  "Rey fernandez_noBackground.webp": { proporcion: 1.7775, arriba: 0.3136, centro: 0.6578, ancho: 0.6781 },
  "Ricardo rodriguez_noBackground.webp": { proporcion: 1.7775, arriba: 0.2869, centro: 0.4587, ancho: 0.3812 },
  "Ricki mendez_noBackground.webp": { proporcion: 1.7775, arriba: 0.2788, centro: 0.4813, ancho: 0.3875 },
  "Ricky guzman_noBackground.webp": { proporcion: 1.7775, arriba: 0.3049, centro: 0.4725, ancho: 0.3312 },
  "Ricky mendez_noBackground.webp": { proporcion: 1.7775, arriba: 0.2788, centro: 0.4813, ancho: 0.3875 },
  "Vicente valenzuela_noBackground.webp": { proporcion: 1.7775, arriba: 0.3256, centro: 0.5153, ancho: 0.4394 },
  "Victor leonardo_noBackground.webp": { proporcion: 1.7775, arriba: 0.2838, centro: 0.4863, ancho: 0.3100 },
  "Victor manuel_noBackground.webp": { proporcion: 1.7775, arriba: 0.2838, centro: 0.4863, ancho: 0.3100 },
  "Welmert de los santos_noBackground.webp": { proporcion: 1.7775, arriba: 0.2627, centro: 0.4894, ancho: 0.3038 },
  "Wilmer pacheco_noBackground.webp": { proporcion: 1.7775, arriba: 0.2338, centro: 0.4894, ancho: 0.3875 },
  "alvaro-recortado.webp": { proporcion: 1.2496, arriba: 0.0649, centro: 0.5040, ancho: 0.9777 },
  "diomedes del villar_noBackground.webp": { proporcion: 1.7775, arriba: 0.2317, centro: 0.4666, ancho: 0.3281 },
  "diraeli de los santos_noBackground.webp": { proporcion: 1.7775, arriba: 0.2296, centro: 0.4891, ancho: 0.4319 },
  "disraeli de los santos_noBackground.webp": { proporcion: 1.7775, arriba: 0.2296, centro: 0.4891, ancho: 0.4319 },
  "manuel heredia_noBackground.webp": { proporcion: 1.7775, arriba: 0.2152, centro: 0.4469, ancho: 0.3325 },
  "moises nunez_noBackground.webp": { proporcion: 1.7775, arriba: 0.2855, centro: 0.5050, ancho: 0.3700 },
};

/** Medidas del recorte de esta ruta; null si no es un recorte conocido. */
export function medidaRecorte(ruta: string): MedidaRecorte | null {
  const archivo = decodeURIComponent(ruta.split("/").pop() ?? "");
  return MEDIDAS_RECORTES[archivo] ?? null;
}

/**
 * Encuadre automático de una foto dentro de su marco, para cuando el
 * administrador no guardó un encuadre a mano (los guardados se respetan).
 * - Recorte de LIBAVIME: la figura queda centrada, con la cabeza arriba
 *   (margenArriba, % del alto del marco) y ocupando anchoFigura del ancho.
 * - Foto subida: llena el marco, centrada, con la cara en el tercio de arriba.
 * Los márgenes en % se calculan sobre el ANCHO del marco (regla de CSS), por
 * eso el desplazamiento vertical usa la proporción de la imagen.
 */
export function estiloFotoAutomatica(ruta: string, anchoFigura = 0.5, margenArriba = 6): CSSProperties {
  const medida = medidaRecorte(ruta);
  if (!medida) {
    return {
      position: "absolute",
      inset: 0,
      width: "100%",
      height: "100%",
      maxWidth: "none",
      objectFit: "cover",
      objectPosition: "50% 25%",
    };
  }
  const ancho = (anchoFigura / medida.ancho) * 100;
  return {
    position: "absolute",
    maxWidth: "none",
    height: "auto",
    width: `${ancho}%`,
    left: "50%",
    marginLeft: `${-medida.centro * ancho}%`,
    top: `${margenArriba}%`,
    marginTop: `${-medida.arriba * medida.proporcion * ancho}%`,
  };
}

export type AjusteEncuadre = { x: number; y: number; zoom: number };

/** Centrado automático más el ajuste fino que guarda el administrador. */
export function estiloFotoConAjuste(ruta: string, anchoFigura: number, ajuste: AjusteEncuadre, unidad: "px" | "%" = "px"): CSSProperties {
  return {
    ...estiloFotoAutomatica(ruta, anchoFigura),
    transform: `translate(${ajuste.x}${unidad}, ${ajuste.y}${unidad}) scale(${ajuste.zoom})`,
    transformOrigin: "center top",
  };
}

/**
 * Separa los encuadres guardados: los nuevos (v: 2, pensados para el centrado
 * automático) y los antiguos (fórmula anterior). Los antiguos ya no se aplican,
 * pero se devuelven para conservarlos tal cual al guardar.
 */
export function separarEncuadres<T extends { v?: number }>(todos: Record<string, T> | null | undefined) {
  const nuevos: Record<string, T> = {};
  const antiguos: Record<string, T> = {};
  for (const [clave, valor] of Object.entries(todos ?? {})) {
    if (valor && typeof valor === "object" && valor.v === 2) nuevos[clave] = valor;
    else antiguos[clave] = valor;
  }
  return { nuevos, antiguos };
}

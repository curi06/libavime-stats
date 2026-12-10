// Constantes y funciones puras del modo app y de las ligas favoritas.
// Sin React ni next/headers: las usan tanto el servidor como el cliente.

export const MARCA_APP = "QuintetoProApp";
export const COOKIE_APP = "qp_app";

export const esUserAgentApp = (ua: string | null | undefined): boolean => !!ua && ua.includes(MARCA_APP);
export const esCookieApp = (valor: string | null | undefined): boolean => valor === "1";

export const COOKIE_FAVORITAS = "qp_favoritas";
export const COOKIE_ULTIMA = "qp_ultima";
export const MAX_FAVORITAS = 20;
const SLUG = /^[a-z0-9-]{3,40}$/;

export const esSlugValido = (s: string) => SLUG.test(s);

/** Texto de la cookie -> slugs válidos, sin repetir, máximo 20. */
export function parsearFavoritas(valor: string | null | undefined): string[] {
  if (!valor) return [];
  const lista = decodeURIComponent(valor).split(",").map((s) => s.trim()).filter(esSlugValido);
  return [...new Set(lista)].slice(0, MAX_FAVORITAS);
}

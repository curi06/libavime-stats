// Ligas favoritas y última liga visitada, en cookies (no localStorage: con
// subdominios cada liga es otro origen). Solo cliente; el servidor lee con
// lib/favoritas-servidor.ts.
"use client";
import { useMemo, useSyncExternalStore } from "react";
import { dominioCookie } from "./dominio";
import { COOKIE_FAVORITAS, COOKIE_ULTIMA, MAX_FAVORITAS, esSlugValido, parsearFavoritas } from "./app-comun";

export { COOKIE_FAVORITAS, COOKIE_ULTIMA, MAX_FAVORITAS, esSlugValido, parsearFavoritas } from "./app-comun";

const UN_ANIO = 60 * 60 * 24 * 365;

export function leerCookie(nombre: string): string {
  if (typeof document === "undefined") return "";
  const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${nombre}=([^;]*)`));
  return m ? m[1] : "";
}

function escribirCookie(nombre: string, valor: string) {
  const dominio = dominioCookie();
  document.cookie =
    `${nombre}=${encodeURIComponent(valor)}; path=/; max-age=${UN_ANIO}; SameSite=Lax` +
    (dominio ? `; domain=${dominio}` : "") +
    (location.protocol === "https:" ? "; Secure" : "");
  window.dispatchEvent(new Event("qp-favoritas"));
}

export const leerFavoritas = () => parsearFavoritas(leerCookie(COOKIE_FAVORITAS));

export function guardarFavoritas(slugs: string[]) {
  escribirCookie(COOKIE_FAVORITAS, [...new Set(slugs.filter(esSlugValido))].slice(0, MAX_FAVORITAS).join(","));
}

/** Añade o quita una liga; devuelve true si queda como favorita. */
export function alternarFavorita(slug: string): boolean {
  if (!esSlugValido(slug)) return false;
  const actuales = leerFavoritas();
  const quedara = !actuales.includes(slug);
  guardarFavoritas(quedara ? [slug, ...actuales] : actuales.filter((s) => s !== slug));
  return quedara;
}

export function leerUltimaLiga(): string | null {
  const v = decodeURIComponent(leerCookie(COOKIE_ULTIMA));
  return esSlugValido(v) ? v : null;
}

export function guardarUltimaLiga(slug: string) {
  if (esSlugValido(slug) && leerUltimaLiga() !== slug) escribirCookie(COOKIE_ULTIMA, slug);
}

const suscribir = (cb: () => void) => {
  window.addEventListener("qp-favoritas", cb);
  return () => window.removeEventListener("qp-favoritas", cb);
};

/** Favoritas actuales (vacío en servidor/hidratación) y función para alternar. */
export function useFavoritas(iniciales: string[] = []) {
  // En servidor/hidratación se usan las favoritas leídas en servidor (si las hay).
  const inicialesCrudo = iniciales.join(",");
  const crudo = useSyncExternalStore(suscribir, () => leerCookie(COOKIE_FAVORITAS), () => inicialesCrudo);
  const favoritas = useMemo(() => parsearFavoritas(crudo), [crudo]);
  return { favoritas, alternar: alternarFavorita };
}

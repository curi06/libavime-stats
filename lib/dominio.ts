// Subdominios por liga (libavime.5prosport.com). Sin dependencias de
// servidor: sirve en el proxy, el servidor y el navegador.
//
// Interruptor: NEXT_PUBLIC_DOMINIO_BASE (p. ej. "5prosport.com"; en pruebas
// locales "localhost:3931", con puerto). Si no está definida, todo funciona
// como siempre (libavime.vercel.app/libavime).
import { SITIO } from "./sitio";

/** Dominio base normalizado: minúsculas, sin esquema ni barras; conserva el puerto. */
export const DOMINIO_BASE = (process.env.NEXT_PUBLIC_DOMINIO_BASE ?? "")
  .trim()
  .toLowerCase()
  .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
  .replace(/\/.*$/, "");

export const subdominiosActivos = () => DOMINIO_BASE !== "";

export const protocolo = DOMINIO_BASE.startsWith("localhost") ? "http" : "https";

/** Rutas y nombres propios de la plataforma: no pueden ser slug de liga ni subdominio. */
export const SLUGS_RESERVADOS: ReadonlySet<string> = new Set([
  // Migración 005
  "admin", "api", "login", "logout", "registro", "plataforma", "ligas",
  "bienvenida", "cuenta", "quinteto", "quinteto-pro", "conoce",
  "planilla", "calendario", "clasificacion", "equipos", "estadisticas",
  "jugadores", "mvp", "partidos", "resultados", "galeria", "ayuda",
  "precios", "contacto", "terminos", "privacidad", "static", "public",
  // Subdominios y rutas técnicas
  "www", "app", "mail", "correo", "smtp", "cdn", "assets", "blog", "help",
  "soporte", "support", "status", "dashboard", "panel", "sitemap", "robots",
  "icons", "logos", "backgrounds", "vercel", "test", "pruebas", "staging",
  "dev", "avisos", "reset-password",
  // Recursos que el proxy sirve por ruta (proxy.ts)
  "icono", "opengraph-image", "manifest.webmanifest",
]);
export const SUBDOMINIOS_RESERVADOS = SLUGS_RESERVADOS;

export const esSlugReservado = (slug: string) => SLUGS_RESERVADOS.has(slug.trim().toLowerCase());

const ETIQUETA_LIGA = /^[a-z0-9-]{3,40}$/;

/** ¿Es una etiqueta válida para slug de liga y no está reservada? */
export const esSlugDeLiga = (slug: string) => ETIQUETA_LIGA.test(slug) && !SLUGS_RESERVADOS.has(slug);

/** Slug de la liga si el host es "<slug>.<base>"; si no, null. */
export function ligaDesdeHost(host: string | null | undefined): string | null {
  if (!subdominiosActivos() || !host) return null;
  const h = host.trim().toLowerCase();
  const sufijo = `.${DOMINIO_BASE}`;
  if (!h.endsWith(sufijo)) return null;
  const izquierda = h.slice(0, -sufijo.length);
  return esSlugDeLiga(izquierda) ? izquierda : null;
}

/** ¿Es el dominio de la plataforma (base o www.base)? */
export function esHostPlataforma(host: string | null | undefined): boolean {
  if (!subdominiosActivos() || !host) return false;
  const h = host.trim().toLowerCase();
  return h === DOMINIO_BASE || h === `www.${DOMINIO_BASE}`;
}

/** Dirección completa de una liga (inactivo: el formato de siempre, /slug). */
export function urlLiga(slug: string, ruta = "/"): string {
  const limpia = ruta.startsWith("/") ? ruta : `/${ruta}`;
  if (subdominiosActivos()) return `${protocolo}://${slug}.${DOMINIO_BASE}${limpia}`;
  return `${SITIO}/${slug}${limpia === "/" ? "" : limpia}`;
}

/** Dirección completa de una página de la plataforma. */
export function urlPlataforma(ruta = "/"): string {
  const limpia = ruta.startsWith("/") ? ruta : `/${ruta}`;
  if (subdominiosActivos()) return `${protocolo}://${DOMINIO_BASE}${limpia}`;
  return `${SITIO}${limpia}`;
}

/** Dominio de las cookies de sesión (compartidas entre subdominios); undefined si no aplica. */
export function dominioCookie(): string | undefined {
  if (!subdominiosActivos()) return undefined;
  const sinPuerto = DOMINIO_BASE.split(":")[0];
  if (!sinPuerto || sinPuerto === "localhost") return undefined;
  return `.${sinPuerto}`;
}

/** Imagen para compartir una liga (Open Graph): absoluta con subdominios; relativa como siempre sin ellos. */
export function imagenCompartirLiga(slug: string): string {
  return subdominiosActivos() ? urlLiga(slug, "/opengraph-image") : `/${slug}/opengraph-image`;
}

/** Enlace a otra liga desde cualquier página: absoluto con subdominios; "/slug/ruta" relativo como siempre sin ellos. */
export function enlaceLiga(slug: string, ruta = "/"): string {
  const limpia = ruta.startsWith("/") ? ruta : `/${ruta}`;
  return subdominiosActivos() ? urlLiga(slug, limpia) : `/${slug}${limpia === "/" ? "" : limpia}`;
}

/** Enlace a una página de la plataforma: absoluto con subdominios (cruza de host); relativo como siempre sin ellos. */
export function enlacePlataforma(ruta = "/"): string {
  return subdominiosActivos() ? urlPlataforma(ruta) : ruta;
}

/** Dirección corta para mostrar en textos: "slug.dominio.com" con subdominios; "/slug" sin ellos. */
export function direccionLiga(slug: string): string {
  return subdominiosActivos() ? `${slug}.${DOMINIO_BASE}` : `/${slug}`;
}

/** Como urlPlataforma, pero sin subdominios conserva el origen de la solicitud (comportamiento de siempre). */
export function urlPlataformaDesde(origen: string, ruta = "/"): string {
  return subdominiosActivos() ? urlPlataforma(ruta) : `${origen}${ruta}`;
}

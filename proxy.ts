import { NextResponse, type NextRequest } from "next/server";
import { protegerSesionAdmin } from "@/lib/supabase-proxy";
import { LIGA_HISTORICA, LIGA_PRINCIPAL, SECCIONES_LIGA } from "@/lib/liga";
import {
  esHostPlataforma,
  esSlugDeLiga,
  ligaDesdeHost,
  subdominiosActivos,
  urlLiga,
  urlPlataforma,
} from "@/lib/dominio";

const SECCIONES = new Set<string>(SECCIONES_LIGA);

// Páginas de primer nivel que viven en el dominio de la plataforma.
const PAGINAS_PLATAFORMA = new Set(["plataforma", "registro", "ligas", "conoce", "quinteto", "terminos", "privacidad", "cuenta", "app"]);
// Se sirven igual en cualquier subdominio (la sesión es compartida).
const PAGINAS_COMPARTIDAS = new Set(["login", "reset-password", "bienvenida"]);
// Archivos generados por Next en la raíz de la plataforma.
const ARCHIVOS_RAIZ = new Set(["opengraph-image"]);
// Recursos de una liga que pueden pedirse con su prefijo (/slug/icono/192…): sin redirigir.
const RECURSOS_LIGA = new Set(["manifest.webmanifest", "icono", "opengraph-image"]);

/** Ruta sin el primer segmento: "/a/b/c" → "/b/c"; "/a" → "/". */
const sinPrimero = (pathname: string) => {
  const resto = pathname.replace(/^\/[^/]*/, "");
  return resto === "" ? "/" : resto;
};

/** Con subdominios activos: decide según el host (liga, plataforma u otro). */
async function proxySubdominios(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const host = (request.headers.get("host") ?? "").toLowerCase();
  const [primero, segundo] = pathname.split("/").filter(Boolean);
  const redirigir = (destino: string) => NextResponse.redirect(destino, 308);

  // 1) Subdominio de una liga: libavime.5prosport.com/...
  const slug = ligaDesdeHost(host);
  if (slug) {
    if (primero && PAGINAS_PLATAFORMA.has(primero)) return redirigir(urlPlataforma(`${pathname}${search}`));
    if (primero && PAGINAS_COMPARTIDAS.has(primero)) {
      return NextResponse.next();
    }
    // Dirección con el prefijo antiguo (/slug/...): la canónica no lo lleva.
    if (primero === slug) {
      if (segundo && RECURSOS_LIGA.has(segundo)) return NextResponse.next();
      return redirigir(urlLiga(slug, `${sinPrimero(pathname)}${search}`));
    }
    const destino = request.nextUrl.clone();
    destino.pathname = pathname === "/" ? `/${slug}` : `/${slug}${pathname}`;
    // La administración exige sesión; el `next` del login es la ruta visible.
    if (primero === "admin") return protegerSesionAdmin(request, destino);
    return NextResponse.rewrite(destino);
  }

  // 2) Dominio de la plataforma: 5prosport.com
  if (esHostPlataforma(host)) {
    if (host.startsWith("www.")) return redirigir(urlPlataforma(`${pathname}${search}`));
    if (pathname === "/") {
      const destino = request.nextUrl.clone();
      destino.pathname = "/conoce";
      return NextResponse.rewrite(destino);
    }
    if (primero === "plataforma") return protegerSesionAdmin(request);
    if (primero && SECCIONES.has(primero)) {
      const principal = LIGA_PRINCIPAL || LIGA_HISTORICA;
      return redirigir(urlLiga(principal, `${pathname}${search}`));
    }
    if (
      primero &&
      !PAGINAS_PLATAFORMA.has(primero) &&
      !PAGINAS_COMPARTIDAS.has(primero) &&
      !ARCHIVOS_RAIZ.has(primero) &&
      esSlugDeLiga(primero)
    ) {
      return redirigir(urlLiga(primero, `${sinPrimero(pathname)}${search}`));
    }
    return NextResponse.next();
  }

  // 3) Cualquier otro host (libavime.vercel.app, despliegues…): al dominio nuevo.
  // La portada va a la liga principal si la hay; si no (NEXT_PUBLIC_LIGA_PRINCIPAL
  // =ninguna), a la presentación de 5Pro Sport. Las secciones antiguas sin liga
  // (/estadisticas…) siguen yendo a LIBAVIME para no romper enlaces compartidos.
  const principal = LIGA_PRINCIPAL || LIGA_HISTORICA;
  if (!primero) return redirigir(LIGA_PRINCIPAL ? urlLiga(LIGA_PRINCIPAL, `/${search}`) : urlPlataforma(`/${search}`));
  if (PAGINAS_PLATAFORMA.has(primero) || PAGINAS_COMPARTIDAS.has(primero) || ARCHIVOS_RAIZ.has(primero)) {
    return redirigir(urlPlataforma(`${pathname}${search}`));
  }
  if (SECCIONES.has(primero)) return redirigir(urlLiga(principal, `${pathname}${search}`));
  if (esSlugDeLiga(primero)) return redirigir(urlLiga(primero, `${sinPrimero(pathname)}${search}`));
  return NextResponse.next();
}

export async function proxy(request: NextRequest) {
  if (subdominiosActivos()) return proxySubdominios(request);

  const { pathname, search } = request.nextUrl;
  const [primero, segundo] = pathname.split("/").filter(Boolean);

  // Direcciones antiguas sin liga (/estadisticas, /admin/partidos, ...):
  // redirigen a la liga principal para no romper enlaces compartidos.
  if (LIGA_PRINCIPAL && primero && SECCIONES.has(primero)) {
    const destino = request.nextUrl.clone();
    destino.pathname = `/${LIGA_PRINCIPAL}${pathname}`;
    destino.search = search;
    return NextResponse.redirect(destino, 308);
  }

  // La portada del dominio muestra la liga principal; sin liga principal,
  // se muestra la presentación de 5Pro Sport (app/page.tsx).
  if (!primero && LIGA_PRINCIPAL) {
    const destino = request.nextUrl.clone();
    destino.pathname = `/${LIGA_PRINCIPAL}`;
    return NextResponse.rewrite(destino);
  }

  // Administración de cualquier liga y panel de la plataforma: exigen sesión.
  if (segundo === "admin" || primero === "plataforma") {
    return protegerSesionAdmin(request);
  }

  return NextResponse.next();
}

export const config = {
  // Todo menos la API, archivos internos de Next y archivos estáticos.
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:png|jpe?g|JPG|svg|webp|ico|gif|txt|xml)$).*)",
  ],
};

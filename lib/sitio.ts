// URL pública del sitio (sin subdominios). Única fuente para los respaldos:
// app/layout.tsx, correos, metadatos e imágenes la usan desde aquí.
//
// Orden: NEXT_PUBLIC_SITIO_URL; si no está y hay dominio propio
// (NEXT_PUBLIC_DOMINIO_BASE, p. ej. "5prosport.com"), ese dominio; si no,
// la dirección de siempre en Vercel. Así, activar el dominio basta para que
// robots, sitemap e imágenes para compartir apunten a él.
// (Se lee el entorno aquí mismo: lib/dominio.ts importa este archivo.)
const dominioBase = (process.env.NEXT_PUBLIC_DOMINIO_BASE ?? "")
  .trim()
  .toLowerCase()
  .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
  .replace(/\/.*$/, "");

const desdeDominio = dominioBase
  ? `${dominioBase.startsWith("localhost") ? "http" : "https"}://${dominioBase}`
  : "";

export const SITIO = (
  process.env.NEXT_PUBLIC_SITIO_URL?.trim() ||
  desdeDominio ||
  "https://libavime.vercel.app"
).replace(/\/+$/, "");

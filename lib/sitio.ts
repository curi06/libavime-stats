// URL pública del sitio (sin subdominios). Única fuente para los respaldos:
// app/layout.tsx, correos, metadatos e imágenes la usan desde aquí.
export const SITIO = (process.env.NEXT_PUBLIC_SITIO_URL?.trim() || "https://libavime.vercel.app").replace(/\/+$/, "");

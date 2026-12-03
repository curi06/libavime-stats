// URL pública del sitio. Misma regla que app/layout.tsx.
export const SITIO = (process.env.NEXT_PUBLIC_SITIO_URL?.trim() || "https://libavime.vercel.app").replace(/\/+$/, "");

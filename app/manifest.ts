import type { MetadataRoute } from "next";
import { LIGA_HISTORICA, LIGA_PRINCIPAL } from "@/lib/liga";

// "App" del dominio raíz. Mientras la portada sea LIBAVIME se conserva tal
// cual (los celulares que ya la instalaron no cambian). Cuando la portada sea
// la presentación de la plataforma (NEXT_PUBLIC_LIGA_PRINCIPAL=ninguna), la
// app es 5Pro Sport. Cada liga tiene además su propia app en /<liga>.
export default function manifest(): MetadataRoute.Manifest {
  if (LIGA_PRINCIPAL === LIGA_HISTORICA) {
    return {
      name: "LIBAVIME",
      short_name: "LIBAVIME",
      description: "Liga de Baloncesto de Visitadores Médicos",
      start_url: "/",
      display: "standalone",
      background_color: "#ffffff",
      theme_color: "#111827",
      orientation: "portrait",
      icons: [
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
    };
  }
  return {
    name: "5Pro Sport",
    short_name: "5Pro Sport",
    description: "Estadísticas, planilla en vivo y diseños para ligas de baloncesto.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0f172a",
    orientation: "portrait",
    icons: [
      { src: "/icons/5pro-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/5pro-512.png", sizes: "512x512", type: "image/png" },
      { src: "/logos/5pro-sport.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}

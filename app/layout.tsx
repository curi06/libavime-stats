import type { Metadata } from "next";
import { Archivo, Big_Shoulders } from "next/font/google";
import "./globals.css";
import { SITIO } from "@/lib/sitio";
import { LIGA_HISTORICA, LIGA_PRINCIPAL } from "@/lib/liga";

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

const marcador = Big_Shoulders({
  variable: "--font-big-shoulders",
  subsets: ["latin"],
  weight: ["700", "900"],
});

// Dirección pública del sitio (lib/sitio.ts), para armar enlaces e imágenes
// absolutos al compartir (WhatsApp, Instagram…).

// Iconos del sitio general. Mientras la portada sea LIBAVIME se conservan los
// suyos; si no, los de 5Pro Sport: en pestañas y buscadores la versión
// simplificada del logo (5pro-favicon-*, se lee en tamaño pequeño) y en el
// iPhone el logo A6 completo. Cada liga define los suyos en app/[liga]/layout.tsx.
const ICONOS = LIGA_PRINCIPAL === LIGA_HISTORICA
  ? { i192: "/icons/icon-192.png", i512: "/icons/icon-512.png", apple: "/icons/apple-touch-icon.png" }
  : { i192: "/icons/5pro-favicon-192.png", i512: "/icons/5pro-favicon-512.png", apple: "/icons/5pro-180.png" };

export const metadata: Metadata = {
  metadataBase: new URL(SITIO),
  openGraph: { siteName: "5Pro Sport", locale: "es_DO", type: "website" },
  twitter: { card: "summary_large_image" },
  title: "5Pro Sport",
  description: "Plataforma de estadísticas para ligas de baloncesto",
  icons: {
    icon: [
      { url: ICONOS.i192, sizes: "192x192", type: "image/png" },
      { url: ICONOS.i512, sizes: "512x512", type: "image/png" },
    ],
    apple: ICONOS.apple,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className={`${archivo.variable} ${marcador.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
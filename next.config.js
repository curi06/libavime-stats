/** @type {import('next').NextConfig} */

// Imágenes permitidas: el almacenamiento público de cualquier proyecto de
// Supabase. Así no se cae la página si los datos traen fotos de otro
// proyecto (p. ej. una copia de producción en el proyecto de pruebas o un
// cambio de proyecto en el futuro).
const nextConfig = {
  allowedDevOrigins: ["172.20.10.2"],

  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },

  // La presentación se llamaba /quinteto (marca anterior): los enlaces
  // compartidos siguen funcionando.
  async redirects() {
    return [{ source: "/quinteto", destination: "/conoce", permanent: true }];
  },

  // Cabeceras de seguridad para todas las respuestas.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Ninguna web ajena puede mostrar el sitio dentro de un marco (clickjacking).
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          // El navegador no adivina tipos de archivo.
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Al salir a otro sitio solo se envía el dominio, no la ruta completa.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Solo HTTPS durante 2 años (incluye los subdominios de las ligas).
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          // Funciones del dispositivo que el sitio no usa.
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
    ];
  },
};

module.exports = nextConfig;

import type { MetadataRoute } from "next";
import { SITIO } from "@/lib/sitio";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/*/admin", "/*/planilla", "/admin", "/planilla", "/plataforma", "/cuenta", "/bienvenida", "/reset-password"],
    },
    sitemap: `${SITIO}/sitemap.xml`,
    host: SITIO,
  };
}

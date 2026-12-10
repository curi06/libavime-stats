import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";
import { traerTodo } from "@/lib/paginar";
import { urlLiga, urlPlataforma } from "@/lib/dominio";

export const revalidate = 3600;

type FilaLiga = { slug: string; creada_en: string | null; aprobada_en: string | null };

const RAIZ = ["/ligas", "/quinteto", "/terminos", "/privacidad", "/registro"];

const SECCIONES: { ruta: string; frecuencia: "daily" | "weekly" }[] = [
  { ruta: "calendario", frecuencia: "weekly" },
  { ruta: "resultados", frecuencia: "daily" },
  { ruta: "clasificacion", frecuencia: "daily" },
  { ruta: "estadisticas", frecuencia: "daily" },
  { ruta: "equipos", frecuencia: "weekly" },
  { ruta: "jugadores", frecuencia: "weekly" },
  { ruta: "mvp", frecuencia: "weekly" },
];

function entradasRaiz(): MetadataRoute.Sitemap {
  return [
    { url: urlPlataforma("/"), changeFrequency: "daily", priority: 1 },
    ...RAIZ.map((r) => ({ url: urlPlataforma(r), changeFrequency: "weekly" as const, priority: 0.6 })),
  ];
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const raiz = entradasRaiz();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !clave) return raiz;

  try {
    const supabase = createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await traerTodo<FilaLiga>((desde, hasta) =>
      supabase
        .from("ligas")
        .select("slug, creada_en, aprobada_en")
        .eq("estado", "activa")
        .order("slug")
        .order("id")
        .range(desde, hasta)
    );
    if (error || !data) {
      console.error("sitemap: no se pudieron leer las ligas", error);
      return raiz;
    }

    const ligas: MetadataRoute.Sitemap = data.flatMap((l) => {
      const fecha = l.aprobada_en ?? l.creada_en;
      const lastModified = fecha ? new Date(fecha) : undefined;
      return [
        { url: urlLiga(l.slug), lastModified, changeFrequency: "daily" as const, priority: 0.8 },
        ...SECCIONES.map((s) => ({
          url: urlLiga(l.slug, `/${s.ruta}`),
          lastModified,
          changeFrequency: s.frecuencia,
          priority: 0.6,
        })),
      ];
    });
    return [...raiz, ...ligas];
  } catch (e) {
    console.error("sitemap: error inesperado", e);
    return raiz;
  }
}

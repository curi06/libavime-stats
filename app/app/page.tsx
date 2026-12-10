import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { crearSupabaseServidor } from "@/lib/supabase-server";
import { enlaceLiga } from "@/lib/dominio";
import { favoritasServidor, ultimaLigaServidor } from "@/lib/favoritas-servidor";
import InicioApp, { type LigaApp } from "@/app/components/app/InicioApp";

export const metadata: Metadata = { title: "Quinteto Pro" };
export const dynamic = "force-dynamic";

/** Inicio de la app móvil: buscador y ligas favoritas. */
export default async function AppPage({ searchParams }: { searchParams: Promise<{ inicio?: string; modo?: string }> }) {
  const { inicio, modo } = await searchParams;

  const supabase = await crearSupabaseServidor();
  const { data } = await supabase
    .from("ligas")
    .select("id, slug, nombre, nombre_corto, ciudad, logo_url, color_primario")
    .eq("estado", "activa")
    .order("nombre");
  const ligas = (data ?? []) as LigaApp[];

  if (inicio === "1") {
    const ultima = await ultimaLigaServidor();
    if (ultima && ligas.some((l) => l.slug === ultima)) redirect(enlaceLiga(ultima));
  }

  const inicial = await favoritasServidor();
  return <InicioApp ligas={ligas} favoritasIniciales={inicial} fijarModo={modo === "app"} />;
}

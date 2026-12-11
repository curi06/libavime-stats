import Link from "next/link";
import type { Metadata } from "next";
import { Boton } from "@/app/components/ui";
import { crearSupabaseServidor } from "@/lib/supabase-server";
import { logoLiga, nombreCortoLiga, type Liga } from "@/lib/liga";
import { enlaceLiga } from "@/lib/dominio";
import { esModoAppServidor } from "@/lib/modo-app-servidor";

export const metadata: Metadata = { title: "Ligas · 5Pro Sport" };
export const dynamic = "force-dynamic";

/** Directorio público de ligas activas. */
export default async function LigasPage() {
  const supabase = await crearSupabaseServidor();
  const { data } = await supabase
    .from("ligas")
    .select("id, slug, nombre, nombre_corto, ciudad, logo_url, color_primario")
    .eq("estado", "activa")
    .order("nombre");
  const ligas = (data ?? []) as Pick<Liga, "id" | "slug" | "nombre" | "nombre_corto" | "ciudad" | "logo_url" | "color_primario">[];

  const modoApp = await esModoAppServidor();

  return (
    <main className="min-h-screen bg-fondo px-4 py-12">
      <div className="mx-auto max-w-5xl">
        <header className="text-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- logo SVG estático */}
          <img src="/logos/5pro-sport.svg" alt="" className="mx-auto h-12 w-12" />
          <h1 className="mt-2 text-4xl font-extrabold text-tinta">Ligas en 5Pro Sport</h1>
          <p className="mt-2 text-tenue">Estadísticas, calendario y resultados de cada liga.</p>
          {!modoApp && (
            <Link href="/quinteto" className="mt-3 inline-flex min-h-11 items-center font-bold text-orange-700 underline">
              ¿Qué es 5Pro Sport?
            </Link>
          )}
        </header>

        <section className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {ligas.map((liga) => (
            <Link
              key={liga.id}
              href={enlaceLiga(liga.slug)}
              className="flex items-center gap-4 rounded-2xl border border-linea bg-superficie p-5 transition hover:bg-fondo"
              style={{ borderTop: `6px solid ${liga.color_primario}` }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- logos de origen variable */}
              <img src={logoLiga(liga)} alt="" className="h-16 w-16 shrink-0 object-contain" />
              <div className="min-w-0">
                <p className="text-xl font-black text-tinta">{nombreCortoLiga(liga)}</p>
                {(liga.ciudad || (liga.nombre !== nombreCortoLiga(liga) && liga.nombre)) && (
                  <p className="text-sm text-tenue">{liga.ciudad || liga.nombre}</p>
                )}
              </div>
            </Link>
          ))}
        </section>

        {!modoApp && (
          <div className="mt-12 text-center">
            <Boton href="/registro" tamano="lg" className="max-w-full bg-orange-700! leading-snug text-white! hover:bg-orange-800!">
              ¿Organizas una liga? Súmala a 5Pro Sport
            </Boton>
          </div>
        )}
      </div>
    </main>
  );
}

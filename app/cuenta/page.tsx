import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { crearSupabaseServidor } from "@/lib/supabase-server";
import { logoLiga, nombreCortoLiga, type Liga } from "@/lib/liga";
import { enlaceLiga, enlacePlataforma } from "@/lib/dominio";
import { Balon, Boton } from "@/app/components/ui";
import CerrarSesionCuenta from "./CerrarSesion";
import EliminarCuenta from "./EliminarCuenta";
import { esModoAppServidor } from "@/lib/modo-app-servidor";

export const metadata: Metadata = { title: "Mi cuenta · 5Pro Sport", robots: { index: false } };
export const dynamic = "force-dynamic";

type LigaMiembro = Pick<Liga, "slug" | "nombre" | "nombre_corto" | "logo_url" | "color_primario" | "estado">;
type Destino = { href: string; titulo: string; detalle: string; logo?: string; color?: string; slug?: string };

/**
 * A dónde ir después de iniciar sesión: si la persona pertenece a una sola
 * liga, entra directo a su panel; si administra la plataforma, al panel de
 * 5Pro Sport; si tiene varias ligas, elige aquí.
 */
export default async function CuentaPage({ searchParams }: { searchParams: Promise<{ ver?: string; liga?: string }> }) {
  const { ver, liga: ligaPedida } = await searchParams;
  // ?liga=slug: se entró desde la página de esa liga → volver a ella tras iniciar sesión.
  const ligaOrigen = ligaPedida && /^[a-z0-9-]{3,40}$/.test(ligaPedida) ? ligaPedida : null;
  const modoApp = await esModoAppServidor();
  const supabase = await crearSupabaseServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    const vuelta = new URLSearchParams();
    if (ver) vuelta.set("ver", "1");
    if (ligaOrigen) vuelta.set("liga", ligaOrigen);
    const q = vuelta.toString();
    redirect(`/login?next=${encodeURIComponent(q ? `/cuenta?${q}` : "/cuenta")}`);
  }

  const [{ data: membresias }, { data: esAdminPlataforma }] = await Promise.all([
    supabase
      .from("miembros_liga")
      .select("rol, ligas(slug, nombre, nombre_corto, logo_url, color_primario, estado)")
      .eq("usuario_id", user.id)
      .eq("activo", true),
    supabase.rpc("es_admin_plataforma"),
  ]);

  const destinos: Destino[] = [];
  if (esAdminPlataforma) {
    destinos.push({ href: "/plataforma", titulo: "Plataforma 5Pro Sport", detalle: "Solicitudes y ligas", logo: "/logos/5pro-sport.svg" });
  }
  for (const m of (membresias ?? []) as unknown as { rol: string; ligas: LigaMiembro | null }[]) {
    const liga = m.ligas;
    if (!liga || liga.estado === "suspendida") continue;
    destinos.push({
      href: enlaceLiga(liga.slug, "/admin"),
      titulo: nombreCortoLiga(liga),
      detalle: liga.estado === "pendiente" ? `${m.rol} · en revisión` : m.rol,
      logo: logoLiga(liga),
      color: liga.color_primario,
      slug: liga.slug,
    });
  }

  if (!ver) {
    // Desde la página de una liga a la que pertenece: directo a esa liga.
    const deOrigen = ligaOrigen ? destinos.find((d) => d.slug === ligaOrigen) : undefined;
    if (deOrigen) redirect(deOrigen.href);
    // La administración de 5Pro Sport entra directo a su panel (desde allí,
    // "Mi cuenta" abre esta página con ?ver=1 para elegir una liga).
    if (esAdminPlataforma) redirect("/plataforma");
    // Una sola liga: directo, sin elegir.
    if (destinos.length === 1) redirect(destinos[0].href);
  }

  return (
    <main className="min-h-screen bg-fondo px-4 py-12">
      <div className="mx-auto max-w-md">
        {/* En la app no hay botón "atrás": vuelta a la pantalla de ligas. */}
        {modoApp && (
          <a href={enlacePlataforma("/app")} className="-mt-6 mb-4 inline-flex min-h-11 items-center font-bold text-orange-700">
            ‹ Ligas
          </a>
        )}
        <header className="text-center">
          <Balon className="mx-auto h-12 w-12 text-orange-600" />
          <h1 className="mt-2 text-3xl font-extrabold text-tinta">Mi cuenta</h1>
          <p className="mt-1 break-all text-sm text-tenue">{user.email}</p>
        </header>

        {destinos.length > 0 ? (
          <section className="mt-8 space-y-3">
            <p className="text-center font-bold text-tenue">¿A dónde quieres entrar?</p>
            {destinos.map((d) => (
              <Link
                key={d.href}
                href={d.href}
                className="flex items-center gap-4 min-h-11 rounded-2xl border border-linea bg-superficie p-4 transition hover:bg-fondo"
                style={d.color ? { borderLeft: `6px solid ${d.color}` } : undefined}
              >
                {d.logo && (
                  // eslint-disable-next-line @next/next/no-img-element -- logos de origen variable
                  <img src={d.logo} alt="" className="h-12 w-12 shrink-0 object-contain" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-lg font-black text-tinta">{d.titulo}</p>
                  <p className="text-sm text-tenue">{d.detalle}</p>
                </div>
                <span aria-hidden="true" className="text-xl text-tenue">→</span>
              </Link>
            ))}
          </section>
        ) : (
          <section className="mt-8 rounded-2xl border border-linea bg-superficie p-6 text-center">
            <p className="font-bold text-tinta">Tu cuenta todavía no pertenece a ninguna liga.</p>
            <p className="mt-2 text-sm text-tenue">
              Si te invitaron, pide al administrador de tu liga que te invite de nuevo. Si organizas una
              liga, puedes solicitar su cuenta.
            </p>
            {!modoApp && (
              <Boton href="/registro" className="mt-5 bg-orange-700! text-white! hover:bg-orange-800!">
                Solicitar mi liga
              </Boton>
            )}
          </section>
        )}

        <div className="mt-8 text-center">
          <CerrarSesionCuenta />
        </div>

        <EliminarCuenta />
      </div>
    </main>
  );
}

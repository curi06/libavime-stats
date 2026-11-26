import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { crearSupabaseServidor } from "@/lib/supabase-server";
import { logoLiga, nombreCortoLiga, rutaLiga, type Liga } from "@/lib/liga";
import CerrarSesionCuenta from "./CerrarSesion";

export const metadata: Metadata = { title: "Mi cuenta · Quinteto Pro", robots: { index: false } };
export const dynamic = "force-dynamic";

type LigaMiembro = Pick<Liga, "slug" | "nombre" | "nombre_corto" | "logo_url" | "color_primario" | "estado">;
type Destino = { href: string; titulo: string; detalle: string; logo?: string; color?: string };

/**
 * A dónde ir después de iniciar sesión: si la persona pertenece a una sola
 * liga, entra directo a su panel; si tiene varias (o es administradora de la
 * plataforma), elige aquí.
 */
export default async function CuentaPage() {
  const supabase = await crearSupabaseServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/cuenta");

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
    destinos.push({ href: "/plataforma", titulo: "Plataforma Quinteto Pro", detalle: "Solicitudes y ligas", logo: "/logos/quinteto-pro.svg" });
  }
  for (const m of (membresias ?? []) as unknown as { rol: string; ligas: LigaMiembro | null }[]) {
    const liga = m.ligas;
    if (!liga || liga.estado === "suspendida") continue;
    destinos.push({
      href: rutaLiga(liga.slug, "/admin"),
      titulo: nombreCortoLiga(liga),
      detalle: liga.estado === "pendiente" ? `${m.rol} · en revisión` : m.rol,
      logo: logoLiga(liga),
      color: liga.color_primario,
    });
  }

  if (destinos.length === 1) redirect(destinos[0].href);

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-12">
      <div className="mx-auto max-w-md">
        <header className="text-center">
          <p className="text-5xl">🏀</p>
          <h1 className="mt-2 text-3xl font-black text-slate-900">Mi cuenta</h1>
          <p className="mt-1 break-all text-sm text-slate-500">{user.email}</p>
        </header>

        {destinos.length > 0 ? (
          <section className="mt-8 space-y-3">
            <p className="text-center font-bold text-slate-600">¿A dónde quieres entrar?</p>
            {destinos.map((d) => (
              <Link
                key={d.href}
                href={d.href}
                className="flex items-center gap-4 rounded-2xl bg-white p-4 shadow transition hover:-translate-y-0.5 hover:shadow-lg"
                style={d.color ? { borderLeft: `6px solid ${d.color}` } : undefined}
              >
                {d.logo && (
                  // eslint-disable-next-line @next/next/no-img-element -- logos de origen variable
                  <img src={d.logo} alt="" className="h-12 w-12 shrink-0 object-contain" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-lg font-black text-slate-900">{d.titulo}</p>
                  <p className="text-sm text-slate-500">{d.detalle}</p>
                </div>
                <span className="text-xl text-slate-400">→</span>
              </Link>
            ))}
          </section>
        ) : (
          <section className="mt-8 rounded-3xl bg-white p-6 text-center shadow">
            <p className="font-bold text-slate-700">Tu cuenta todavía no pertenece a ninguna liga.</p>
            <p className="mt-2 text-sm text-slate-500">
              Si te invitaron, pide al administrador de tu liga que te invite de nuevo. Si organizas una
              liga, puedes solicitar su cuenta.
            </p>
            <Link href="/registro" className="mt-5 inline-block rounded-xl bg-orange-500 px-5 py-3 font-black text-white">
              Solicitar mi liga
            </Link>
          </section>
        )}

        <div className="mt-8 text-center">
          <CerrarSesionCuenta />
        </div>
      </div>
    </main>
  );
}

import { redirect } from "next/navigation";
import { crearSupabaseServidor } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

/**
 * El panel de la plataforma es solo para la administración de Quinteto Pro.
 * Los datos ya los protege la API (403); aquí además nadie más ve la pantalla:
 * sin sesión va al login y una cuenta de liga vuelve a su propia cuenta.
 */
export default async function PlataformaLayout({ children }: { children: React.ReactNode }) {
  const supabase = await crearSupabaseServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=%2Fplataforma");
  const { data: esAdmin } = await supabase.rpc("es_admin_plataforma");
  if (esAdmin !== true) redirect("/cuenta");
  return <>{children}</>;
}

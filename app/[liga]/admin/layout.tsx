import Link from "next/link";
import { Lock } from "lucide-react";
import { notFound } from "next/navigation";
import AdminSidebar, { ContenidoPanel } from "@/app/components/AdminSidebar";
import AvisoPlan from "@/app/components/AvisoPlan";
import { RolProvider } from "@/app/components/admin/RolContext";
import { obtenerLiga } from "@/lib/liga-servidor";
import { crearSupabaseServidor } from "@/lib/supabase-server";
import { nombreCortoLiga, rutaLiga } from "@/lib/liga";
import { rolTesoreriaValido } from "@/lib/tesoreria";

export const metadata = { title: "Administración", robots: { index: false } };

export default async function AdminLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ liga: string }>;
}) {
  const datos = await obtenerLiga((await params).liga);
  if (!datos) notFound();
  const { liga } = datos;

  // El proxy ya exige sesión; aquí se exige además ser miembro de ESTA liga.
  const supabase = await crearSupabaseServidor();
  const { data: rol } = await supabase.rpc("mi_rol_en_liga", { p_liga: liga.id });

  // Funciones del plan (null si no se pudieron leer: entonces no se oculta nada).
  const { data: funcionesPlan } = await supabase.rpc("funciones_liga", { p_liga: liga.id });
  const funciones = Array.isArray(funcionesPlan) ? (funcionesPlan as string[]) : null;

  if (!rol) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-fondo p-6">
        <div className="max-w-md rounded-xl border border-linea bg-superficie p-8 text-center">
          <Lock aria-hidden="true" className="mx-auto h-12 w-12 text-tenue" />
          <h1 className="mt-4 text-2xl font-black text-tinta">Sin acceso</h1>
          <p className="mt-3 text-tenue">
            Tu cuenta no pertenece al equipo de {nombreCortoLiga(liga)}. Si crees que es un
            error, pide a un administrador de la liga que te invite.
          </p>
          <Link
            href={rutaLiga(liga.slug)}
            className="mt-6 inline-block min-h-11 rounded-lg bg-liga px-6 py-3 font-bold text-liga-texto"
          >
            Ir a la página de la liga
          </Link>
        </div>
      </main>
    );
  }

  // Entrenador: su equipo (null si su plan ya no incluye entrenadores).
  let equipoEntrenador: { id: number; nombre: string } | null = null;
  if (rol === "Entrenador") {
    const { data: equipoId } = await supabase.rpc("equipo_de_entrenador", { p_liga: liga.id });
    const equipo = datos.equipos.find((e) => e.id === Number(equipoId));
    if (equipoId != null && equipo) equipoEntrenador = { id: equipo.id, nombre: equipo.nombre };
  }

  // Rol en la tesorería (null si el plan no la incluye o la persona no tiene rol).
  const { data: rolTes } = await supabase.rpc("rol_tesoreria", { p_liga: liga.id });
  const rolTesoreria = rolTesoreriaValido(rolTes);

  return (
    <div className="flex min-h-screen flex-col bg-fondo md:flex-row">
      <AdminSidebar esAdministrador={rol === "Administrador"} rol={String(rol)} funciones={funciones} rolTesoreria={rolTesoreria} />

      <main className="min-w-0 flex-1 p-4 pt-20 md:p-10">
        <RolProvider rol={String(rol)} equipoEntrenador={equipoEntrenador} rolTesoreria={rolTesoreria}>
          {rol === "Administrador" && <AvisoPlan />}
          <ContenidoPanel funciones={funciones}>{children}</ContenidoPanel>
        </RolProvider>
      </main>
    </div>
  );
}

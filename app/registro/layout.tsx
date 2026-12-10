import { redirect } from "next/navigation";
import { esModoAppServidor } from "@/lib/modo-app-servidor";

// La página de registro es de cliente: la redirección de la app vive aquí.
export default async function RegistroLayout({ children }: { children: React.ReactNode }) {
  if (await esModoAppServidor()) redirect("/app");
  return children;
}

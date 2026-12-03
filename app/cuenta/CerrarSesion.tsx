"use client";

import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function CerrarSesionCuenta() {
  const router = useRouter();
  async function cerrar() {
    await fetch("/api/auth/logout", { method: "POST" });
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }
  return (
    <button type="button" onClick={() => void cerrar()} className="inline-flex min-h-11 items-center font-bold text-tenue underline hover:text-tinta">
      Cerrar sesión
    </button>
  );
}

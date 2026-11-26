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
    <button type="button" onClick={() => void cerrar()} className="font-bold text-slate-500 underline">
      Cerrar sesión
    </button>
  );
}

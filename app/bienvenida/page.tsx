"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { enlaceLiga } from "@/lib/dominio";
import { Aviso, Boton, Campo } from "@/app/components/ui";

// Página a la que llega una persona invitada desde el correo de Supabase.
// Acepta los tres formatos de enlace (código, token_hash o tokens en el
// fragmento #) y le pide crear su contraseña.
export default function BienvenidaPage() {
  const [estado, setEstado] = useState<"verificando" | "listo" | "error" | "hecho">("verificando");
  const [correo, setCorreo] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const [error, setError] = useState("");
  const [liga, setLiga] = useState("");

  useEffect(() => {
    async function abrirSesion() {
      const url = new URL(window.location.href);
      setLiga((url.searchParams.get("liga") ?? "").replace(/[^a-z0-9-]/g, ""));
      const fragmento = new URLSearchParams(url.hash.replace(/^#/, ""));

      try {
        if (url.searchParams.get("code")) {
          const { error } = await supabase.auth.exchangeCodeForSession(url.searchParams.get("code")!);
          if (error) throw error;
        } else if (url.searchParams.get("token_hash")) {
          const { error } = await supabase.auth.verifyOtp({
            token_hash: url.searchParams.get("token_hash")!,
            type: "invite",
          });
          if (error) throw error;
        } else if (fragmento.get("access_token") && fragmento.get("refresh_token")) {
          const { error } = await supabase.auth.setSession({
            access_token: fragmento.get("access_token")!,
            refresh_token: fragmento.get("refresh_token")!,
          });
          if (error) throw error;
          window.history.replaceState(null, "", url.pathname + url.search);
        }

        const { data } = await supabase.auth.getUser();
        if (!data.user) throw new Error("sin sesión");
        setCorreo(data.user.email ?? "");
        setEstado("listo");
      } catch {
        setEstado("error");
      }
    }
    void abrirSesion();
  }, []);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (contrasena.length < 10) return setError("La contraseña debe tener al menos 10 caracteres.");
    if (contrasena !== confirmacion) return setError("Las contraseñas no coinciden.");
    const { error } = await supabase.auth.updateUser({ password: contrasena });
    if (error) return setError(error.message);
    setEstado("hecho");
  }

  const destino = liga ? enlaceLiga(liga, "/admin") : "/login";

  return (
    <main className="flex min-h-screen items-center justify-center bg-fondo p-4">
      <div className="w-full max-w-md bg-superficie border border-linea rounded-2xl p-6 md:p-8">
        <h1 className="text-2xl md:text-3xl font-extrabold text-tinta">
          Bienvenido a Quinteto Pro
        </h1>

        {estado === "verificando" && <p className="mt-6 text-tenue">Verificando tu invitación…</p>}

        {estado === "error" && (
          <div className="mt-6 space-y-2 text-tenue">
            <p>El enlace de invitación no es válido o ya venció.</p>
            <p>Pide al administrador de tu liga que te invite de nuevo.</p>
          </div>
        )}

        {estado === "listo" && (
          <form onSubmit={guardar} className="mt-6 space-y-4">
            <p className="text-tenue">
              Crea una contraseña para <strong className="text-tinta">{correo}</strong>.
            </p>
            <Campo
              etiqueta="Contraseña"
              ayuda="Mínimo 10 caracteres."
              type="password"
              autoComplete="new-password"
              value={contrasena}
              onChange={(e) => setContrasena(e.target.value)}
            />
            <Campo
              etiqueta="Repite la contraseña"
              type="password"
              autoComplete="new-password"
              value={confirmacion}
              onChange={(e) => setConfirmacion(e.target.value)}
            />
            {error && <Aviso tipo="error">{error}</Aviso>}
            <Boton type="submit" className="w-full">Guardar contraseña</Boton>
            <p className="text-center text-sm text-tenue">
              Al crear tu contraseña aceptas los <Link href="/terminos" className="underline">Términos de uso</Link> y la{" "}
              <Link href="/privacidad" className="underline">Política de privacidad</Link>.
            </p>
          </form>
        )}

        {estado === "hecho" && (
          <div className="mt-6 space-y-4">
            <Aviso tipo="exito"><span aria-hidden="true">✅ </span>¡Listo! Tu cuenta está activa.</Aviso>
            <Boton href={destino}>Entrar al panel de tu liga</Boton>
          </div>
        )}
      </div>
    </main>
  );
}

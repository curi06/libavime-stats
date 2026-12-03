"use client";

import { FormEvent, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Aviso, Boton, Campo } from "@/app/components/ui";

type Estado = "verificando" | "listo" | "guardando" | "hecho" | "error";

export default function ResetPasswordPage() {
  const [estado, setEstado] = useState<Estado>("verificando");
  const [contrasena, setContrasena] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const [mensaje, setMensaje] = useState("");

  useEffect(() => {
    let vigente = true;

    async function verificarEnlace() {
      const url = new URL(window.location.href);
      const fragmento = new URLSearchParams(url.hash.replace(/^#/, ""));
      let error: Error | null = null;

      try {
        const code = url.searchParams.get("code");
        const tokenHash = url.searchParams.get("token_hash");

        if (code) {
          const resultado = await supabase.auth.exchangeCodeForSession(code);
          error = resultado.error;
        } else if (tokenHash) {
          const resultado = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: "recovery",
          });
          error = resultado.error;
        } else if (fragmento.get("access_token") && fragmento.get("refresh_token")) {
          const resultado = await supabase.auth.setSession({
            access_token: fragmento.get("access_token")!,
            refresh_token: fragmento.get("refresh_token")!,
          });
          error = resultado.error;
        }

        if (error) throw error;

        const { data, error: errorUsuario } = await supabase.auth.getUser();
        if (errorUsuario || !data.user) throw new Error("enlace inválido o vencido");

        // Quita el código o los tokens de la barra de direcciones después de
        // establecer la sesión de recuperación.
        url.searchParams.delete("code");
        url.searchParams.delete("token_hash");
        url.searchParams.delete("type");
        window.history.replaceState(null, "", `${url.pathname}${url.search}`);

        if (vigente) setEstado("listo");
      } catch {
        if (vigente) {
          setMensaje("El enlace de recuperación no es válido o ya venció. Solicita uno nuevo desde Iniciar sesión.");
          setEstado("error");
        }
      }
    }

    void verificarEnlace();
    return () => {
      vigente = false;
    };
  }, []);

  async function guardarContrasena(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setMensaje("");

    if (contrasena.length < 10) {
      setMensaje("La contraseña debe tener al menos 10 caracteres.");
      return;
    }
    if (contrasena !== confirmacion) {
      setMensaje("Las contraseñas no coinciden.");
      return;
    }

    setEstado("guardando");
    const { error } = await supabase.auth.updateUser({ password: contrasena });
    if (error) {
      // Mostrar el motivo devuelto por Auth para poder distinguir una política
      // de contraseña de una sesión de recuperación inválida o vencida.
      setMensaje(error.message || "No se pudo actualizar la contraseña.");
      setEstado("listo");
      return;
    }

    setContrasena("");
    setConfirmacion("");
    setEstado("hecho");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-fondo p-4">
      <section className="w-full max-w-md bg-superficie border border-linea rounded-2xl p-6 md:p-8">
        <h1 className="text-2xl md:text-3xl font-extrabold text-tinta">
          <span aria-hidden="true">🔐 </span>Restablecer contraseña
        </h1>

        {estado === "verificando" && (
          <p className="mt-6 text-tenue">Verificando el enlace…</p>
        )}

        {estado === "error" && (
          <div className="mt-6 space-y-4">
            <Aviso tipo="error">{mensaje}</Aviso>
            <Boton href="/login">Volver a iniciar sesión</Boton>
          </div>
        )}

        {(estado === "listo" || estado === "guardando") && (
          <form onSubmit={guardarContrasena} className="mt-6 space-y-4">
            <p className="text-tenue">Escribe una contraseña nueva para tu cuenta.</p>
            <Campo
              etiqueta="Contraseña nueva"
              ayuda="Mínimo 10 caracteres."
              type="password"
              autoComplete="new-password"
              minLength={10}
              required
              value={contrasena}
              onChange={(evento) => setContrasena(evento.target.value)}
            />
            <Campo
              etiqueta="Repite la contraseña"
              type="password"
              autoComplete="new-password"
              minLength={10}
              required
              value={confirmacion}
              onChange={(evento) => setConfirmacion(evento.target.value)}
            />
            {mensaje && <Aviso tipo="error">{mensaje}</Aviso>}
            <Boton type="submit" cargando={estado === "guardando"} className="w-full">
              Guardar contraseña
            </Boton>
          </form>
        )}

        {estado === "hecho" && (
          <div className="mt-6 space-y-4">
            <Aviso tipo="exito"><span aria-hidden="true">✅ </span>Tu contraseña se actualizó.</Aviso>
            <Boton href="/login">Iniciar sesión</Boton>
          </div>
        )}
      </section>
    </main>
  );
}

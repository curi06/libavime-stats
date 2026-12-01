"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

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
      setMensaje("No se pudo actualizar la contraseña. Solicita un enlace nuevo e inténtalo otra vez.");
      setEstado("listo");
      return;
    }

    setContrasena("");
    setConfirmacion("");
    setEstado("hecho");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
      <section className="w-full max-w-md rounded-3xl bg-white p-8 shadow-xl">
        <p className="text-center text-5xl" aria-hidden="true">🔐</p>
        <h1 className="mt-3 text-center text-2xl font-black text-blue-950">
          Restablecer contraseña
        </h1>

        {estado === "verificando" && (
          <p className="mt-6 text-center text-slate-600">Verificando el enlace…</p>
        )}

        {estado === "error" && (
          <div className="mt-6 text-center text-slate-700">
            <p role="alert">{mensaje}</p>
            <Link href="/login" className="mt-4 inline-block font-bold text-blue-900 underline">
              Volver a iniciar sesión
            </Link>
          </div>
        )}

        {(estado === "listo" || estado === "guardando") && (
          <form onSubmit={guardarContrasena} className="mt-6 space-y-4">
            <p className="text-center text-slate-600">Escribe una contraseña nueva para tu cuenta.</p>
            <input
              type="password"
              autoComplete="new-password"
              minLength={10}
              required
              placeholder="Contraseña nueva (mínimo 10 caracteres)"
              className="w-full rounded-xl border border-slate-300 p-3"
              value={contrasena}
              onChange={(evento) => setContrasena(evento.target.value)}
            />
            <input
              type="password"
              autoComplete="new-password"
              minLength={10}
              required
              placeholder="Repite la contraseña"
              className="w-full rounded-xl border border-slate-300 p-3"
              value={confirmacion}
              onChange={(evento) => setConfirmacion(evento.target.value)}
            />
            {mensaje && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{mensaje}</p>}
            <button
              type="submit"
              disabled={estado === "guardando"}
              className="w-full rounded-xl bg-blue-950 py-3 font-black text-white disabled:opacity-50"
            >
              {estado === "guardando" ? "Guardando…" : "Guardar contraseña"}
            </button>
          </form>
        )}

        {estado === "hecho" && (
          <div className="mt-6 text-center">
            <p className="font-bold text-green-700">✅ Tu contraseña se actualizó.</p>
            <Link href="/login" className="mt-4 inline-block rounded-xl bg-blue-950 px-6 py-3 font-black text-white">
              Iniciar sesión
            </Link>
          </div>
        )}
      </section>
    </main>
  );
}
